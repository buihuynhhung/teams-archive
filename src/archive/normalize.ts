import type { ConversationKind, ExportMessage } from '../types/shared';
import type { ArchivedMessage } from '../types/archive';

function asText(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function timestampMs(iso: string): number {
  const n = Date.parse(iso);
  return Number.isFinite(n) ? n : 0;
}

export function toArchivedMessage(
  msg: ExportMessage,
  conv: { id: string; name: string; kind: ConversationKind },
): ArchivedMessage | null {
  const messageId = asText(msg.id).trim();
  if (!messageId) return null;
  const text = asText(msg.text);
  const subject = asText(msg.subject) || undefined;
  const author = asText(msg.author) || '[unknown]';
  const timestamp = asText(msg.timestamp);
  const mentions = (msg.mentions || []).map(m => m.name).filter(Boolean);
  const attachments = (msg.attachments || [])
    .map(a => ({
      label: asText(a.label) || asText(a.href) || 'file',
      href: a.href,
      type: a.type ?? null,
    }))
    .filter(a => a.label);
  const replyToAuthor = msg.replyTo?.author;
  const replyToText = msg.replyTo?.text;
  const replyToId = msg.replyTo?.id;
  const searchText = [
    author,
    subject,
    text,
    replyToAuthor,
    replyToText,
    mentions.join(' '),
    attachments.map(a => a.label).join(' '),
    conv.name,
  ]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();

  return {
    id: `${conv.id}::${messageId}`,
    messageId,
    conversationId: conv.id,
    conversationName: conv.name,
    kind: conv.kind,
    author,
    timestamp,
    timestampMs: timestampMs(timestamp),
    text,
    subject,
    threadId: asText(msg.threadId) || (replyToId || messageId),
    replyToId,
    replyToAuthor,
    replyToText,
    mentions,
    attachments,
    system: Boolean(msg.system),
    edited: Boolean(msg.edited),
    deleted: Boolean(msg.deleted),
    searchText,
  };
}

export function newestIso(messages: ArchivedMessage[]): string | undefined {
  let best = '';
  for (const m of messages) {
    if (m.timestamp && m.timestamp > best) best = m.timestamp;
  }
  return best || undefined;
}
