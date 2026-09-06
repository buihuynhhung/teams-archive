import type { ArchivedConversation, ArchivedMessage } from '../types/archive';
import { channelThreadId } from './thread';

const DB_NAME = 'teams-archive';
const DB_VERSION = 2;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = event => {
      const db = req.result;
      const tx = (event.target as IDBOpenDBRequest).transaction;
      if (!db.objectStoreNames.contains('conversations')) {
        db.createObjectStore('conversations', { keyPath: 'id' });
      }
      let store: IDBObjectStore;
      if (!db.objectStoreNames.contains('messages')) {
        store = db.createObjectStore('messages', { keyPath: 'id' });
        store.createIndex('conversationId', 'conversationId', { unique: false });
        store.createIndex('timestampMs', 'timestampMs', { unique: false });
        store.createIndex('author', 'author', { unique: false });
      } else {
        store = tx!.objectStore('messages');
      }
      if (!store.indexNames.contains('threadId')) {
        store.createIndex('threadId', 'threadId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Không mở được IndexedDB'));
    };
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putConversation(row: ArchivedConversation): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('conversations', 'readwrite');
  tx.objectStore('conversations').put(row);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getConversation(id: string): Promise<ArchivedConversation | undefined> {
  const db = await openDb();
  return reqToPromise(db.transaction('conversations').objectStore('conversations').get(id));
}

export async function listConversations(): Promise<ArchivedConversation[]> {
  const db = await openDb();
  const rows = await reqToPromise(
    db.transaction('conversations').objectStore('conversations').getAll(),
  );
  return (rows as ArchivedConversation[]).sort((a, b) => (b.lastSyncedAt || 0) - (a.lastSyncedAt || 0));
}

export async function upsertMessages(messages: ArchivedMessage[]): Promise<number> {
  if (messages.length === 0) return 0;
  const db = await openDb();
  const tx = db.transaction('messages', 'readwrite');
  const store = tx.objectStore('messages');
  for (const m of messages) store.put(m);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return messages.length;
}

export async function getMessage(id: string): Promise<ArchivedMessage | undefined> {
  const db = await openDb();
  return reqToPromise(db.transaction('messages').objectStore('messages').get(id));
}

export async function listThread(conversationId: string, threadId: string): Promise<ArchivedMessage[]> {
  const rows: ArchivedMessage[] = [];
  await iterateMessages(conversationId, m => {
    if (m.messageId === threadId || m.threadId === threadId || m.replyToId === threadId) {
      rows.push(m);
    }
  });
  rows.sort((a, b) => a.timestampMs - b.timestampMs || a.id.localeCompare(b.id));
  return rows;
}

/** One pass: conversationId -> threadId -> messages. */
export async function indexConversationThreads(
  conversationId: string,
): Promise<Map<string, ArchivedMessage[]>> {
  const map = new Map<string, ArchivedMessage[]>();
  await iterateMessages(conversationId, m => {
    const tid = channelThreadId(m);
    const list = map.get(tid);
    if (list) list.push(m);
    else map.set(tid, [m]);
  });
  for (const list of map.values()) {
    list.sort((a, b) => a.timestampMs - b.timestampMs || a.id.localeCompare(b.id));
  }
  return map;
}

export async function countMessages(conversationId?: string): Promise<number> {
  const db = await openDb();
  const store = db.transaction('messages').objectStore('messages');
  if (!conversationId) return reqToPromise(store.count());
  return reqToPromise(store.index('conversationId').count(IDBKeyRange.only(conversationId)));
}

export async function iterateMessages(
  conversationId: string | undefined,
  visit: (m: ArchivedMessage) => void,
): Promise<void> {
  const db = await openDb();
  const store = db.transaction('messages').objectStore('messages');
  const source: IDBIndex | IDBObjectStore = conversationId
    ? store.index('conversationId')
    : store;
  const range = conversationId ? IDBKeyRange.only(conversationId) : undefined;
  await new Promise<void>((resolve, reject) => {
    const cursorReq = source.openCursor(range);
    cursorReq.onerror = () => reject(cursorReq.error);
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) {
        resolve();
        return;
      }
      visit(cursor.value as ArchivedMessage);
      cursor.continue();
    };
  });
}

export async function exportMessages(conversationId?: string): Promise<ArchivedMessage[]> {
  const out: ArchivedMessage[] = [];
  await iterateMessages(conversationId, m => { out.push(m); });
  out.sort((a, b) => a.timestampMs - b.timestampMs || a.id.localeCompare(b.id));
  return out;
}

export async function deleteConversation(conversationId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['conversations', 'messages'], 'readwrite');
  tx.objectStore('conversations').delete(conversationId);
  const index = tx.objectStore('messages').index('conversationId');
  await new Promise<void>((resolve, reject) => {
    const cursorReq = index.openKeyCursor(IDBKeyRange.only(conversationId));
    cursorReq.onerror = () => reject(cursorReq.error);
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) return;
      tx.objectStore('messages').delete(cursor.primaryKey);
      cursor.continue();
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAll(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['conversations', 'messages'], 'readwrite');
  tx.objectStore('conversations').clear();
  tx.objectStore('messages').clear();
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function stats(): Promise<{ conversations: number; messages: number }> {
  const db = await openDb();
  const tx = db.transaction(['conversations', 'messages']);
  const conversations = await reqToPromise(tx.objectStore('conversations').count());
  const messages = await reqToPromise(tx.objectStore('messages').count());
  return { conversations, messages };
}
