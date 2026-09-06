import type { ConversationKind, ConversationSummary, FolderSummary } from './shared';

export type ArchivedAttachment = {
  label: string;
  href?: string;
  type?: string | null;
};

export type ArchivedMessage = {
  /** `${conversationId}::${messageId}` */
  id: string;
  messageId: string;
  conversationId: string;
  conversationName: string;
  kind: ConversationKind;
  author: string;
  timestamp: string;
  timestampMs: number;
  text: string;
  subject?: string;
  /** Root post id for a channel thread; own id when this is the root. */
  threadId?: string;
  replyToId?: string;
  replyToAuthor?: string;
  replyToText?: string;
  mentions: string[];
  attachments: ArchivedAttachment[];
  system: boolean;
  edited: boolean;
  deleted: boolean;
  /** Lowercase blob used for local search. */
  searchText: string;
};

export type ArchivedConversation = {
  id: string;
  kind: ConversationKind;
  name: string;
  subtitle?: string;
  lastActivity?: string;
  lastSyncedAt: number;
  /** Newest message timestamp kept from the last ingest (ISO). */
  cursorIso?: string;
  messageCount: number;
};

export type IngestProgress = {
  phase: 'idle' | 'starting' | 'list' | 'scrape' | 'replies' | 'save' | 'complete' | 'error' | 'cancelled';
  repliesSoFar?: number;
  conversationId?: string;
  conversationName?: string;
  conversationIndex?: number;
  conversationTotal?: number;
  messagesSoFar?: number;
  saved?: number;
  error?: string;
};

export type SearchQuery = {
  q: string;
  conversationId?: string;
  author?: string;
  startMs?: number;
  endMs?: number;
  includeSystem?: boolean;
  limit?: number;
  offset?: number;
};

export type SearchHit = {
  message: ArchivedMessage;
  snippet: string;
};

export type SearchThread = {
  root: ArchivedMessage | null;
  /** Full thread, oldest-first (root first when present). */
  messages: ArchivedMessage[];
  hits: SearchHit[];
  replyCount: number;
};

export type SearchResponse = {
  hits: SearchHit[];
  threads: SearchThread[];
  total: number;
};

export type ListConversationsOk = {
  ok: true;
  conversations: ConversationSummary[];
  folders?: FolderSummary[];
};

export type ListConversationsErr = { ok: false; error: string };
export type ListConversationsResult = ListConversationsOk | ListConversationsErr;
