import type { ArchivedMessage, SearchHit, SearchQuery, SearchResponse, SearchThread } from '../types/archive';
import { indexConversationThreads, iterateMessages } from '../archive/db';
import { channelThreadId, isChannelMessage } from '../archive/thread';

function tokenize(q: string): string[] {
  return q
    .toLowerCase()
    .split(/[\s,;]+/)
    .map(t => t.trim())
    .filter(t => t.length >= 2);
}

export function makeSnippet(text: string, tokens: string[], radius = 90): string {
  const hay = text || '';
  if (!hay) return '';
  if (tokens.length === 0) return hay.length > 280 ? hay.slice(0, 280) + '…' : hay;
  const lower = hay.toLowerCase();
  let idx = -1;
  for (const t of tokens) {
    const i = lower.indexOf(t);
    if (i >= 0 && (idx < 0 || i < idx)) idx = i;
  }
  if (idx < 0) return hay.length > 280 ? hay.slice(0, 280) + '…' : hay;
  const start = Math.max(0, idx - radius);
  const end = Math.min(hay.length, idx + radius);
  return `${start > 0 ? '…' : ''}${hay.slice(start, end)}${end < hay.length ? '…' : ''}`;
}

function matches(m: ArchivedMessage, tokens: string[], q: SearchQuery): boolean {
  if (q.conversationId && m.conversationId !== q.conversationId) return false;
  if (q.author) {
    const a = q.author.toLowerCase();
    if (!m.author.toLowerCase().includes(a)) return false;
  }
  if (typeof q.startMs === 'number' && m.timestampMs && m.timestampMs < q.startMs) return false;
  if (typeof q.endMs === 'number' && m.timestampMs && m.timestampMs > q.endMs) return false;
  if (!q.includeSystem && m.system) return false;
  if (tokens.length === 0) return true;
  return tokens.every(t => m.searchText.includes(t));
}

function score(m: ArchivedMessage, tokens: string[]): number {
  if (tokens.length === 0) return m.timestampMs;
  let s = 0;
  for (const t of tokens) {
    if (m.author.toLowerCase().includes(t)) s += 8;
    if (m.subject?.toLowerCase().includes(t)) s += 6;
    if (m.text.toLowerCase().includes(t)) s += 4;
    if (m.attachments.some(a => a.label.toLowerCase().includes(t))) s += 5;
    if (m.searchText.includes(t)) s += 1;
  }
  s += Math.min(3, m.timestampMs / 1e13);
  return s;
}

function pickRoot(threadMsgs: ArchivedMessage[], tid: string): ArchivedMessage | null {
  return threadMsgs.find(m => m.messageId === tid)
    || threadMsgs.find(m => !m.replyToId || m.replyToId === m.messageId)
    || threadMsgs[0]
    || null;
}

export async function searchArchive(q: SearchQuery): Promise<SearchResponse> {
  const tokens = tokenize(q.q || '');
  const limit = Math.min(Math.max(q.limit ?? 30, 1), 80);
  const offset = Math.max(q.offset ?? 0, 0);
  const ranked: { m: ArchivedMessage; s: number }[] = [];

  await iterateMessages(q.conversationId, m => {
    if (!matches(m, tokens, q)) return;
    ranked.push({ m, s: score(m, tokens) });
  });

  const groups = new Map<string, { convId: string; tid: string; hits: ArchivedMessage[]; best: number; channel: boolean }>();
  const order: string[] = [];
  for (const { m, s } of ranked) {
    const channel = isChannelMessage(m);
    const tid = channel ? channelThreadId(m) : m.messageId;
    const key = `${m.conversationId}::${tid}`;
    let g = groups.get(key);
    if (!g) {
      g = { convId: m.conversationId, tid, hits: [], best: s, channel };
      groups.set(key, g);
      order.push(key);
    }
    g.hits.push(m);
    if (s > g.best) g.best = s;
  }

  order.sort((a, b) => {
    const ga = groups.get(a)!;
    const gb = groups.get(b)!;
    return gb.best - ga.best;
  });

  const total = order.length;
  const sliceKeys = order.slice(offset, offset + limit);

  const indexes = new Map<string, Map<string, ArchivedMessage[]>>();
  for (const key of sliceKeys) {
    const g = groups.get(key)!;
    if (!g.channel || indexes.has(g.convId)) continue;
    indexes.set(g.convId, await indexConversationThreads(g.convId));
  }

  const threads: SearchThread[] = [];
  const hits: SearchHit[] = [];
  for (const key of sliceKeys) {
    const g = groups.get(key)!;
    const hitSet = new Set(g.hits.map(m => m.id));
    const toHit = (m: ArchivedMessage): SearchHit => ({
      message: m,
      snippet: makeSnippet([m.subject, m.text].filter(Boolean).join(' — '), tokens),
    });

    if (!g.channel) {
      const flatHits = g.hits
        .sort((a, b) => b.timestampMs - a.timestampMs)
        .map(toHit);
      hits.push(...flatHits);
      for (const h of flatHits) {
        threads.push({ root: h.message, messages: [h.message], hits: [h], replyCount: 0 });
      }
      continue;
    }

    const bucket = indexes.get(g.convId)?.get(g.tid) || [];
    const byId = new Map(bucket.map(m => [m.messageId, m]));
    for (const h of g.hits) {
      if (!byId.has(h.messageId)) {
        bucket.push(h);
        byId.set(h.messageId, h);
      }
    }
    bucket.sort((a, b) => a.timestampMs - b.timestampMs || a.id.localeCompare(b.id));
    const root = pickRoot(bucket, g.tid);
    const messages = root
      ? [root, ...bucket.filter(m => m.messageId !== root.messageId)]
      : bucket;
    const threadHits = messages.filter(m => hitSet.has(m.id)).map(toHit);
    hits.push(...threadHits);
    threads.push({
      root,
      messages,
      hits: threadHits,
      replyCount: Math.max(0, messages.length - (root ? 1 : 0)),
    });
  }

  return { hits, threads, total };
}
