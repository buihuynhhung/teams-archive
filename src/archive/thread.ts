import type { ArchivedMessage } from '../types/archive';

function normId(id?: string | null): string {
  return (id || '').trim();
}

/** Stable id of the channel post that owns this message. */
export function channelThreadId(m: ArchivedMessage): string {
  const reply = normId(m.replyToId);
  if (reply && reply !== m.messageId) return reply;
  const thread = normId(m.threadId);
  if (thread && thread !== m.messageId) return thread;
  return m.messageId;
}

export function isChannelId(id?: string | null): boolean {
  return /@thread\.(tacv2|skype)$/i.test(id || '');
}

export function isChannelMessage(m: ArchivedMessage): boolean {
  return m.kind === 'channel' || isChannelId(m.conversationId);
}

export function belongsToThread(m: ArchivedMessage, threadId: string): boolean {
  return m.messageId === threadId || channelThreadId(m) === threadId;
}

export type ChannelThread = {
  root: ArchivedMessage;
  replies: ArchivedMessage[];
};

function indexById(messages: ArchivedMessage[]): Map<string, ArchivedMessage> {
  const map = new Map<string, ArchivedMessage>();
  for (const m of messages) {
    if (m.messageId) map.set(m.messageId, m);
  }
  return map;
}

function declaredParentId(m: ArchivedMessage): string | null {
  const reply = normId(m.replyToId);
  if (reply && reply !== m.messageId) return reply;
  const thread = normId(m.threadId);
  if (thread && thread !== m.messageId) return thread;
  return null;
}

function quoteKey(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 80).toLowerCase();
}

function indexQuotes(messages: ArchivedMessage[]): Map<string, ArchivedMessage> {
  const map = new Map<string, ArchivedMessage>();
  for (const p of messages) {
    if (declaredParentId(p)) continue;
    const keys = [quoteKey(p.text || ''), quoteKey(p.subject || '')].filter(k => k.length >= 12);
    for (const k of keys) {
      const short = k.slice(0, 40);
      const prev = map.get(short);
      if (!prev) map.set(short, p);
    }
  }
  return map;
}

function matchByQuote(orphan: ArchivedMessage, quotes: Map<string, ArchivedMessage>): ArchivedMessage | null {
  const q = quoteKey(orphan.replyToText || '');
  if (q.length < 12) return null;
  return quotes.get(q.slice(0, 40)) || null;
}

function syntheticRoot(parentId: string, replies: ArchivedMessage[]): ArchivedMessage {
  const first = replies[0];
  return {
    ...first,
    id: `${first.conversationId}::${parentId}`,
    messageId: parentId,
    text: first.replyToText || first.text,
    author: first.replyToAuthor || first.author,
    subject: first.subject,
    replyToId: undefined,
    replyToText: undefined,
    replyToAuthor: undefined,
    threadId: parentId,
    timestampMs: Math.min(...replies.map(r => r.timestampMs || 0)),
  };
}

/**
 * Channel timeline is threads, never a flat date merge.
 * A message is a reply if it declares a parent id (even when that parent
 * is missing from the archive) or if its quote matches an earlier post.
 */
export function clusterChannelThreads(messages: ArchivedMessage[]): ChannelThread[] {
  const byId = indexById(messages);
  const parentOf = new Map<string, string>();

  for (const m of messages) {
    const declared = declaredParentId(m);
    if (declared) parentOf.set(m.messageId, declared);
  }

  const quotes = indexQuotes(messages);
  for (const m of messages) {
    if (parentOf.has(m.messageId)) continue;
    if (!m.replyToText) continue;
    const hit = matchByQuote(m, quotes);
    if (hit && hit.messageId !== m.messageId) parentOf.set(m.messageId, hit.messageId);
  }

  const rootIdOf = (m: ArchivedMessage): string => {
    const seen = new Set<string>();
    let id = m.messageId;
    while (parentOf.has(id)) {
      if (seen.has(id)) break;
      seen.add(id);
      id = parentOf.get(id)!;
    }
    return id;
  };

  const buckets = new Map<string, ArchivedMessage[]>();
  const rootMsgs = new Map<string, ArchivedMessage>();
  for (const m of messages) {
    const rid = parentOf.has(m.messageId) ? rootIdOf(m) : m.messageId;
    if (rid === m.messageId && !parentOf.has(m.messageId)) {
      rootMsgs.set(m.messageId, m);
      if (!buckets.has(m.messageId)) buckets.set(m.messageId, []);
      continue;
    }
    const list = buckets.get(rid);
    if (list) list.push(m);
    else buckets.set(rid, [m]);
  }

  const threads: ChannelThread[] = [];
  const seen = new Set<string>();
  for (const [rid, replies] of buckets) {
    seen.add(rid);
    const root = rootMsgs.get(rid) || byId.get(rid) || syntheticRoot(rid, replies);
    const kids = replies
      .filter(r => r.messageId !== root.messageId)
      .sort((a, b) => a.timestampMs - b.timestampMs || a.id.localeCompare(b.id));
    threads.push({ root, replies: kids });
  }
  for (const [id, root] of rootMsgs) {
    if (seen.has(id)) continue;
    threads.push({ root, replies: [] });
  }

  threads.sort((a, b) => a.root.timestampMs - b.root.timestampMs || a.root.id.localeCompare(b.root.id));
  return threads;
}
