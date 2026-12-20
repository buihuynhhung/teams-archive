import {
  discover,
  fetchAllMessages,
  fetchPageWithRetry,
  getIc3Token,
  getSkypeToken,
  type TeamsApiConfig,
  type TeamsApiMessage,
} from '../content/api-client';
import { convertApiMessages } from '../content/api-converter';
import { readConversationList, readReplychainParentMap } from '../content/teams-state';
import type { ExportMessage, ScrapeOptions } from '../types/shared';
import { fetchChannelMessagesWithReplies, type ChannelFetchProgress } from './graph';

export async function readTeamId(conversationId: string): Promise<string | null> {
  try {
    const rows = await readConversationList();
    const row = rows.find(r => r.id === conversationId);
    return row?.threadProperties?.groupId || null;
  } catch {
    return null;
  }
}

function parentIdFromRaw(msg: TeamsApiMessage): string | null {
  const self = String(msg.id || '');
  const props = (msg.properties || {}) as Record<string, unknown>;
  for (const key of ['replyToId', 'parentMessageId', 'parentId', 'parentid', 'rootMessageId']) {
    const v = props[key];
    if (typeof v === 'string' && v && v !== self) return v;
  }
  const blob = `${msg.conversationid || ''} ${msg.conversationLink || ''} ${JSON.stringify(props)}`;
  const hit = blob.match(/messageid[=:](\d{8,})/i);
  if (hit && hit[1] !== self) return hit[1];
  return null;
}

function applyParentMap(messages: ExportMessage[], parentMap: Map<string, string>): ExportMessage[] {
  for (const m of messages) {
    if (!m.id) continue;
    const p = parentMap.get(m.id);
    if (!p || p === m.id) continue;
    m.threadId = p;
    m.replyTo = {
      id: p,
      author: m.replyTo?.author || '',
      timestamp: m.replyTo?.timestamp || '',
      text: m.replyTo?.text || '',
    };
  }
  return messages;
}

function stampFromRaw(converted: ExportMessage[], raw: TeamsApiMessage[]): ExportMessage[] {
  const rawById = new Map(raw.filter(r => r.id).map(r => [String(r.id), r]));
  for (const m of converted) {
    if (!m.id || (m.replyTo?.id && m.replyTo.id !== m.id)) continue;
    const src = rawById.get(m.id);
    if (!src) continue;
    const pid = parentIdFromRaw(src);
    if (!pid) continue;
    m.threadId = pid;
    m.replyTo = {
      id: pid,
      author: m.replyTo?.author || '',
      timestamp: m.replyTo?.timestamp || '',
      text: m.replyTo?.text || '',
    };
  }
  return stampChannelThreads(converted);
}

function stampChannelThreads(messages: ExportMessage[]): ExportMessage[] {
  const byId = new Map(messages.filter(m => m.id).map(m => [m.id as string, m]));
  for (const m of messages) {
    const parentId = m.replyTo?.id;
    if (parentId) {
      m.threadId = parentId;
      const parent = byId.get(parentId);
      if (parent && (!m.replyTo?.text || !m.replyTo?.author)) {
        m.replyTo = {
          id: parentId,
          author: m.replyTo?.author || parent.author || '',
          timestamp: m.replyTo?.timestamp || parent.timestamp || '',
          text: m.replyTo?.text || (parent.text || parent.subject || '').slice(0, 240),
        };
      }
    } else if (!m.threadId) {
      m.threadId = m.id || null;
    }
  }
  return messages;
}

function mergeById(into: ExportMessage[], extra: ExportMessage[]): ExportMessage[] {
  const map = new Map<string, ExportMessage>();
  for (const m of into) {
    if (m.id) map.set(m.id, m);
  }
  for (const m of extra) {
    if (!m.id) continue;
    const prev = map.get(m.id);
    map.set(m.id, prev ? { ...prev, ...m, threadId: m.threadId || prev.threadId } : m);
  }
  return [...map.values()];
}

async function ic3Config(): Promise<TeamsApiConfig | null> {
  const skype = await getSkypeToken();
  const ic3 = await getIc3Token();
  if (!skype || !ic3) return null;
  const { chatServiceUrl, userRegion } = await discover(skype);
  return { chatServiceUrl, userRegion, ic3Token: ic3 };
}

/**
 * Probe unofficial IC3 nested-thread URLs. Channel replies often live under
 * `conversationId;messageid=rootId` rather than the parent channel stream.
 */
async function fetchIc3RepliesForRoot(
  config: TeamsApiConfig,
  conversationId: string,
  root: ExportMessage,
  signal?: AbortSignal,
): Promise<ExportMessage[]> {
  if (!root.id) return [];
  const nestedId = `${conversationId};messageid=${root.id}`;
  const urls = [
    `${config.chatServiceUrl}/v1/users/ME/conversations/${encodeURIComponent(nestedId)}/messages?pageSize=200&startTime=1&view=msnp24Equivalent%7CsupportsMessageProperties`,
    `${config.chatServiceUrl}/v1/users/ME/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(root.id)}`,
  ];
  const scrapeOpts: ScrapeOptions = { includeReplies: true, includeReactions: true, includeSystem: true };
  for (const url of urls) {
    try {
      const data = await fetchPageWithRetry(url, config.ic3Token, signal);
      const asRecord = data as { messages?: TeamsApiMessage[]; id?: string };
      const raw: TeamsApiMessage[] = Array.isArray(asRecord.messages)
        ? asRecord.messages
        : asRecord.id
          ? [asRecord as TeamsApiMessage]
          : [];
      if (raw.length === 0) continue;
      const converted = convertApiMessages(raw as TeamsApiMessage[], scrapeOpts);
      return converted
        .filter(m => m.id && m.id !== root.id)
        .map(m => ({
          ...m,
          threadId: root.id,
          replyTo: m.replyTo?.id
            ? m.replyTo
            : {
                id: root.id,
                author: root.author || '',
                timestamp: root.timestamp || '',
                text: (root.text || root.subject || '').slice(0, 240),
              },
        }));
    } catch {
      continue;
    }
  }
  return [];
}

export async function loadChannelMessages(opts: {
  conversationId: string;
  userId?: string | null;
  startAtISO?: string | null;
  signal?: AbortSignal;
  onProgress?: (p: ChannelFetchProgress) => void;
  ic3Messages?: TeamsApiMessage[];
}): Promise<{ messages: ExportMessage[]; source: 'graph' | 'ic3'; teamId?: string | null }> {
  const teamId = await readTeamId(opts.conversationId);
  let parentMap = new Map<string, string>();
  try {
    parentMap = await readReplychainParentMap(opts.conversationId);
  } catch {
    /* optional */
  }

  if (teamId) {
    const graph = await fetchChannelMessagesWithReplies({
      teamId,
      channelId: opts.conversationId,
      startAtISO: opts.startAtISO,
      signal: opts.signal,
      onProgress: opts.onProgress,
    });
    if (graph.ok) {
      return {
        messages: stampChannelThreads(applyParentMap(graph.messages, parentMap)),
        source: 'graph',
        teamId,
      };
    }
    console.warn('[Teams Archive] Graph channel replies unavailable:', graph.reason);
  }

  const config = await ic3Config();
  let ic3Raw = opts.ic3Messages;
  if (!ic3Raw && config) {
    ic3Raw = await fetchAllMessages(
      config,
      opts.conversationId,
      p => opts.onProgress?.({ phase: 'graph', messagesSoFar: p.messagesSoFar }),
      opts.signal,
      opts.startAtISO,
    );
  }
  const converted = applyParentMap(
    stampFromRaw(
      convertApiMessages(
        ic3Raw || [],
        { includeReplies: true, includeReactions: true, includeSystem: true, startAtISO: opts.startAtISO },
        opts.userId,
      ),
      ic3Raw || [],
    ),
    parentMap,
  );

  if (config && converted.length) {
    const roots = converted.filter(m => m.id && (!m.replyTo?.id || m.replyTo.id === m.id));
    let extra: ExportMessage[] = [];
    // Probe the first few roots; if none yield replies, skip the rest.
    const probe = roots.slice(0, 3);
    let probeHits = 0;
    for (const root of probe) {
      if (opts.signal?.aborted) break;
      const got = await fetchIc3RepliesForRoot(config, opts.conversationId, root, opts.signal);
      extra = extra.concat(got);
      if (got.length) probeHits++;
      await new Promise(r => setTimeout(r, 120));
    }
    if (probeHits > 0) {
      const rest = roots.slice(3);
      for (let i = 0; i < rest.length; i++) {
        if (opts.signal?.aborted) break;
        extra = extra.concat(await fetchIc3RepliesForRoot(config, opts.conversationId, rest[i], opts.signal));
        if (i % 5 === 0) {
          opts.onProgress?.({
            phase: 'replies',
            messagesSoFar: converted.length + extra.length,
            repliesSoFar: i + 3,
            roots: roots.length,
          });
        }
        await new Promise(r => setTimeout(r, 120));
      }
    }
    return { messages: stampChannelThreads(mergeById(converted, extra)), source: 'ic3', teamId };
  }

  return { messages: converted, source: 'ic3', teamId };
}
