import { getGraphToken } from '../content/api-client';
import { isMicrosoftApiHost } from '../utils/teams-urls';
import type { Attachment, ExportMessage, ReplyContext } from '../types/shared';

export type GraphChatMessage = {
  id?: string;
  replyToId?: string | null;
  createdDateTime?: string;
  lastModifiedDateTime?: string;
  lastEditedDateTime?: string | null;
  deletedDateTime?: string | null;
  subject?: string | null;
  importance?: string;
  from?: {
    user?: { displayName?: string; id?: string };
    application?: { displayName?: string };
  };
  body?: { contentType?: string; content?: string };
  mentions?: Array<{ mentionText?: string }>;
  attachments?: Array<{ name?: string; contentUrl?: string; contentType?: string }>;
  replies?: GraphChatMessage[];
  'replies@odata.nextLink'?: string;
};

type GraphPage = {
  value?: GraphChatMessage[];
  '@odata.nextLink'?: string;
};

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function graphBaseFromToken(token: string): string {
  try {
    const payload = token.split('.')[1] || '';
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { aud?: string };
    if (String(json.aud || '').includes('microsoft.us')) return 'https://graph.microsoft.us/v1.0';
  } catch {
    /* commercial default */
  }
  return 'https://graph.microsoft.com/v1.0';
}

async function graphFetch(url: string, token: string, signal?: AbortSignal): Promise<Response> {
  if (!isMicrosoftApiHost(url)) {
    throw new Error(`Từ chối gọi Graph tới host lạ: ${url.slice(0, 80)}`);
  }
  let wait = 1000;
  for (let attempt = 0; attempt < 5; attempt++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const fresh = (await getGraphToken()) || token;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${fresh}` },
      signal,
    });
    if (resp.status === 429 || resp.status === 503) {
      const retryAfter = Number(resp.headers.get('Retry-After'));
      const ms = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : wait;
      await sleep(Math.min(ms, 30_000));
      wait = Math.min(wait * 2, 16_000);
      continue;
    }
    return resp;
  }
  throw new Error('Graph bị rate-limit sau nhiều lần thử');
}

function htmlToPlain(html: string): string {
  if (!html) return '';
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  return (body.textContent || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+\n/g, '\n')
    .trim();
}

export function graphToExport(msg: GraphChatMessage, root?: ExportMessage): ExportMessage | null {
  const id = String(msg.id || '').trim();
  if (!id) return null;
  const deleted = Boolean(msg.deletedDateTime);
  const author = msg.from?.user?.displayName || msg.from?.application?.displayName || '[unknown]';
  const timestamp = msg.createdDateTime || msg.lastModifiedDateTime || '';
  const rawHtml = msg.body?.content || '';
  const text = deleted ? '[message deleted]' : htmlToPlain(rawHtml);
  // Graph sometimes omits replyToId on /replies payloads. If we were given
  // the parent post, always pin the reply to that thread.
  const replyToId = msg.replyToId || root?.id || undefined;
  let replyTo: ReplyContext | null = null;
  if (replyToId && replyToId !== id) {
    replyTo = {
      id: replyToId,
      author: root?.author || '',
      timestamp: root?.timestamp || '',
      text: (root?.text || root?.subject || '').slice(0, 240),
    };
  }
  const attachments: Attachment[] = (msg.attachments || [])
    .filter(a => a.name || a.contentUrl)
    .map(a => ({
      label: a.name || a.contentUrl || 'file',
      href: a.contentUrl,
      type: a.contentType || null,
    }));
  const mentions = (msg.mentions || [])
    .map(m => m.mentionText)
    .filter((n): n is string => Boolean(n))
    .map(name => ({ name }));
  return {
    id,
    threadId: replyToId && replyToId !== id ? replyToId : id,
    author,
    timestamp,
    text,
    subject: msg.subject || undefined,
    edited: Boolean(msg.lastEditedDateTime),
    deleted,
    importance: msg.importance,
    replyTo,
    attachments,
    mentions: mentions.length ? mentions : undefined,
  };
}

export type ChannelFetchProgress = {
  phase: 'graph' | 'replies';
  messagesSoFar: number;
  repliesSoFar?: number;
  roots?: number;
};

export async function fetchChannelMessagesWithReplies(opts: {
  teamId: string;
  channelId: string;
  startAtISO?: string | null;
  signal?: AbortSignal;
  onProgress?: (p: ChannelFetchProgress) => void;
}): Promise<{ ok: true; messages: ExportMessage[] } | { ok: false; reason: string }> {
  const token = await getGraphToken();
  if (!token) return { ok: false, reason: 'no-graph-token' };

  const base = graphBaseFromToken(token);
  const team = encodeURIComponent(opts.teamId);
  const channel = encodeURIComponent(opts.channelId);
  const startAtMs = opts.startAtISO ? Date.parse(opts.startAtISO) : NaN;

  let url: string | null = `${base}/teams/${team}/channels/${channel}/messages?$top=50&$expand=replies`;
  const out: ExportMessage[] = [];
  let pages = 0;
  let expandSupported = true;
  let expandedReplyCount = 0;

  const consumeReplies = async (rootGraph: GraphChatMessage, root: ExportMessage) => {
    const collected = [...(rootGraph.replies || [])];
    let next = rootGraph['replies@odata.nextLink'];
    while (next) {
      if (opts.signal?.aborted) break;
      const resp = await graphFetch(next, token, opts.signal);
      if (!resp.ok) break;
      const page = (await resp.json()) as GraphPage;
      collected.push(...(page.value || []));
      next = page['@odata.nextLink'];
      await sleep(120);
    }
    for (const r of collected) {
      const converted = graphToExport(r, root);
      if (converted) out.push(converted);
    }
    return collected.length;
  };

  while (url && pages < 200) {
    if (opts.signal?.aborted) break;
    pages++;
    const resp = await graphFetch(url, token, opts.signal);
    if (resp.status === 400 && expandSupported && url.includes('$expand=replies')) {
      expandSupported = false;
      url = `${base}/teams/${team}/channels/${channel}/messages?$top=50`;
      continue;
    }
    if (resp.status === 401 || resp.status === 403) {
      return { ok: false, reason: `graph-${resp.status}` };
    }
    if (!resp.ok) {
      return { ok: false, reason: `graph-${resp.status}` };
    }
    const page = (await resp.json()) as GraphPage;
    const batch = page.value || [];
    if (batch.length === 0) break;

    let replies = 0;
    for (const raw of batch) {
      const item = graphToExport(raw);
      if (!item) continue;
      // List APIs sometimes include thread replies as top-level rows.
      // Do not promote those to roots (that flattened the timeline).
      if (item.replyTo?.id && item.replyTo.id !== item.id) {
        out.push(item);
        continue;
      }
      item.threadId = item.id;
      out.push(item);
      if (expandSupported) {
        replies += await consumeReplies(raw, item);
      }
    }
    expandedReplyCount += replies;
    opts.onProgress?.({
      phase: 'graph',
      messagesSoFar: out.length,
      repliesSoFar: replies,
      roots: batch.length,
    });

    if (
      Number.isFinite(startAtMs) &&
      batch.every(m => {
        const ts = Date.parse(m.lastModifiedDateTime || m.createdDateTime || '');
        return Number.isFinite(ts) && ts < startAtMs;
      })
    ) {
      break;
    }

    url = page['@odata.nextLink'] || null;
    if (url) await sleep(150);
  }

  if (expandSupported && expandedReplyCount === 0 && out.length > 0) {
    expandSupported = false;
  }

  if (!expandSupported) {
    const roots = out.filter(m => !m.replyTo?.id && m.id);
    let done = 0;
    const queue = [...roots];
    const worker = async () => {
      while (queue.length) {
        if (opts.signal?.aborted) return;
        const root = queue.shift();
        if (!root?.id) continue;
        const replyUrl = `${base}/teams/${team}/channels/${channel}/messages/${encodeURIComponent(root.id)}/replies?$top=50`;
        let next: string | null = replyUrl;
        while (next) {
          const resp = await graphFetch(next, token, opts.signal);
          if (!resp.ok) break;
          const page = (await resp.json()) as GraphPage;
          for (const raw of page.value || []) {
            const converted = graphToExport(raw, root);
            if (converted) out.push(converted);
          }
          next = page['@odata.nextLink'] || null;
          if (next) await sleep(120);
        }
        done++;
        if (done % 5 === 0 || queue.length === 0) {
          opts.onProgress?.({
            phase: 'replies',
            messagesSoFar: out.length,
            repliesSoFar: done,
            roots: roots.length,
          });
        }
        await sleep(80);
      }
    };
    const n = Math.min(3, roots.length || 1);
    await Promise.all(Array.from({ length: n }, () => worker()));
  }

  return { ok: true, messages: out };
}
