import { defineBackground } from 'wxt/sandbox';
import { newestIso, toArchivedMessage } from '../archive/normalize';
import {
  clearAll,
  countMessages,
  deleteConversation,
  exportMessages,
  getConversation,
  listConversations,
  putConversation,
  stats,
  upsertMessages,
} from '../archive/db';
import { searchArchive } from '../search/query';
import type { ArchivedConversation, IngestProgress, SearchQuery } from '../types/archive';
import type { ConversationKind, ConversationSummary, ExportMessage, ExportMeta, ScrapeResult } from '../types/shared';
import { archiveJsonlName } from '../utils/filename';
import { isTeamsUrl } from '../utils/teams-urls';

type RuntimeMsg = { type?: string } & Record<string, unknown>;

const pendingScrapes = new Map<
  string,
  {
    resolve: (r: ScrapeResult & { kind?: ConversationKind }) => void;
    reject: (e: Error) => void;
  }
>();

let ingestAbort: AbortController | null = null;
let lastProgress: IngestProgress = { phase: 'idle' };

function broadcast(progress: IngestProgress) {
  lastProgress = progress;
  try {
    void chrome.runtime.sendMessage({ type: 'INGEST_PROGRESS', payload: progress });
  } catch {
    /* side panel may be closed */
  }
}

function sendMessageToTab<T = unknown>(tabId: number, msg: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, msg as never, { frameId: 0 }, resp => {
      const err = chrome.runtime.lastError;
      if (err) reject(new Error(err.message));
      else resolve(resp as T);
    });
  });
}

async function findTeamsTab(): Promise<chrome.tabs.Tab> {
  const tabs = await chrome.tabs.query({});
  const hit = tabs.find(t => isTeamsUrl(t.url || ''));
  if (!hit?.id) throw new Error('Hãy mở Teams trên web (teams.microsoft.com hoặc teams.cloud.microsoft) rồi thử lại.');
  return hit;
}

async function ensureContentScript(tabId: number) {
  try {
    const pong = await sendMessageToTab<{ ok?: boolean }>(tabId, { type: 'PING' });
    if (pong?.ok) return;
  } catch {
    /* inject */
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ['content-scripts/content.js'],
    });
  } catch (e) {
    throw new Error(`Không gắn được content script: ${(e as Error).message || String(e)}`, { cause: e });
  }
  for (let i = 0; i < 8; i++) {
    await new Promise(r => setTimeout(r, 80));
    try {
      const pong = await sendMessageToTab<{ ok?: boolean }>(tabId, { type: 'PING' });
      if (pong?.ok) return;
    } catch {
      /* retry */
    }
  }
  throw new Error('Content script không phản hồi. Tải lại tab Teams rồi thử lại.');
}

async function requestScrape(
  tabId: number,
  options: Record<string, unknown>,
): Promise<ScrapeResult & { kind?: ConversationKind }> {
  const requestId = `${tabId}-${Date.now()}`;
  let streamResolve!: (r: ScrapeResult & { kind?: ConversationKind }) => void;
  let streamReject!: (e: Error) => void;
  const streamPromise = new Promise<ScrapeResult & { kind?: ConversationKind }>((resolve, reject) => {
    streamResolve = resolve;
    streamReject = reject;
  });
  streamPromise.catch(() => {
    /* noop until awaited */
  });
  pendingScrapes.set(requestId, { resolve: streamResolve, reject: streamReject });

  try {
    const res = await sendMessageToTab<{ ok?: boolean; streaming?: boolean; error?: string; cancelled?: boolean }>(
      tabId,
      { type: 'SCRAPE_TEAMS', options, requestId },
    );
    if (!res) {
      pendingScrapes.delete(requestId);
      throw new Error('Content script không trả lời.');
    }
    if (res.cancelled) {
      pendingScrapes.delete(requestId);
      throw new Error('cancelled');
    }
    if (res.error) {
      pendingScrapes.delete(requestId);
      throw new Error(res.error);
    }
    if (res.streaming) {
      return await streamPromise;
    }
    pendingScrapes.delete(requestId);
    return res as unknown as ScrapeResult;
  } catch (err) {
    pendingScrapes.delete(requestId);
    throw err;
  }
}

async function ingestOne(
  tabId: number,
  conv: { id: string; title: string; kind?: ConversationKind },
  incremental: boolean,
): Promise<{ saved: number; total: number }> {
  const existing = await getConversation(conv.id);
  let startAtISO: string | null = null;
  if (incremental && existing?.cursorIso) {
    const t = Date.parse(existing.cursorIso);
    if (Number.isFinite(t)) startAtISO = new Date(t - 60 * 60 * 1000).toISOString();
  }

  broadcast({
    ...lastProgress,
    phase: 'scrape',
    conversationId: conv.id,
    conversationName: conv.title,
    messagesSoFar: 0,
  });

  const result = await requestScrape(tabId, {
    conversationId: conv.id,
    conversationTitle: conv.title,
    conversationKind: conv.kind,
    startAtISO,
    includeSystem: true,
  });

  const kind: ConversationKind =
    result.kind || (result.meta as { kind?: ConversationKind } | undefined)?.kind || conv.kind || 'chat';
  const title = (result.meta?.title as string) || conv.title;
  const records = (result.messages || [])
    .map(m => toArchivedMessage(m, { id: conv.id, name: title, kind }))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));

  broadcast({
    ...lastProgress,
    phase: 'save',
    conversationId: conv.id,
    conversationName: title,
    messagesSoFar: records.length,
  });

  await upsertMessages(records);
  const messageCount = await countMessages(conv.id);
  const batchNewest = newestIso(records);
  const cursorIso = [batchNewest, existing?.cursorIso].filter(Boolean).sort().pop();
  const row: ArchivedConversation = {
    id: conv.id,
    kind,
    name: title,
    lastSyncedAt: Date.now(),
    cursorIso,
    messageCount,
  };
  await putConversation(row);
  return { saved: records.length, total: messageCount };
}

async function handleIngest(payload: { conversationIds?: string[]; current?: boolean; incremental?: boolean }) {
  if (
    ingestAbort &&
    lastProgress.phase !== 'idle' &&
    lastProgress.phase !== 'complete' &&
    lastProgress.phase !== 'error' &&
    lastProgress.phase !== 'cancelled'
  ) {
    throw new Error('Đang có lần lưu khác chạy.');
  }
  ingestAbort = new AbortController();
  const signal = ingestAbort.signal;
  try {
    broadcast({ phase: 'starting' });
    const tab = await findTeamsTab();
    await ensureContentScript(tab.id!);

    const targets: Array<{ id: string; title: string; kind?: ConversationKind }> = [];
    if (payload.current) {
      const { convId } = await sendMessageToTab<{ convId: string | null }>(tab.id!, { type: 'GET_CONV_ID' });
      if (!convId) throw new Error('Không thấy chat/channel đang mở. Hãy mở một hội thoại trên Teams.');
      targets.push({ id: convId, title: convId });
    } else if (payload.conversationIds?.length) {
      const list = await sendMessageToTab<{ ok: boolean; conversations?: ConversationSummary[]; error?: string }>(
        tab.id!,
        { type: 'LIST_CONVERSATIONS_QUICK' },
      );
      const byId = new Map((list.conversations || []).map(c => [c.id, c]));
      for (const id of payload.conversationIds) {
        const row = byId.get(id);
        targets.push({ id, title: row?.name || id, kind: row?.kind });
      }
    } else {
      throw new Error('Chưa chọn hội thoại nào.');
    }

    let saved = 0;
    for (let i = 0; i < targets.length; i++) {
      if (signal.aborted) throw new Error('cancelled');
      const conv = targets[i];
      broadcast({
        phase: 'scrape',
        conversationId: conv.id,
        conversationName: conv.title,
        conversationIndex: i + 1,
        conversationTotal: targets.length,
        messagesSoFar: 0,
        saved,
      });
      const result = await ingestOne(tab.id!, conv, payload.incremental !== false);
      saved += result.saved;
      if (i < targets.length - 1) await new Promise(r => setTimeout(r, 250));
    }
    broadcast({ phase: 'complete', saved, conversationTotal: targets.length });
    return { ok: true, saved, conversations: targets.length };
  } catch (e) {
    const message = (e as Error).message || String(e);
    if (message === 'cancelled' || signal.aborted) {
      broadcast({ phase: 'cancelled' });
      return { ok: false, cancelled: true };
    }
    broadcast({ phase: 'error', error: message });
    return { ok: false, error: message };
  } finally {
    ingestAbort = null;
  }
}

function downloadText(filename: string, body: string) {
  const url = `data:application/json;charset=utf-8,${encodeURIComponent(body)}`;
  return chrome.downloads.download({ url, filename, saveAs: true });
}

export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener(() => {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  });
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

  chrome.runtime.onConnect.addListener(port => {
    if (!port.name.startsWith('scrape-result:')) return;
    const requestId = port.name.slice('scrape-result:'.length);
    const pending = pendingScrapes.get(requestId);
    if (!pending) {
      port.disconnect();
      return;
    }
    const messages: ExportMessage[] = [];
    let meta: ExportMeta = {};
    let kind: ConversationKind | undefined;
    const safety = setTimeout(
      () => {
        if (pendingScrapes.has(requestId)) {
          pendingScrapes.delete(requestId);
          pending.reject(new Error('Luồng scrape bị ngắt.'));
        }
      },
      10 * 60 * 1000,
    );

    port.onMessage.addListener(
      (msg: { type?: string; messages?: ExportMessage[]; meta?: ExportMeta; error?: string }) => {
        if (msg.type === 'meta') {
          meta = msg.meta || {};
          kind = (msg.meta as { kind?: ConversationKind } | undefined)?.kind;
        } else if (msg.type === 'messages' && Array.isArray(msg.messages)) {
          messages.push(...msg.messages);
          if (lastProgress.phase === 'scrape') {
            broadcast({ ...lastProgress, messagesSoFar: messages.length });
          }
        } else if (msg.type === 'done') {
          clearTimeout(safety);
          pendingScrapes.delete(requestId);
          pending.resolve({ messages, meta, kind });
        } else if (msg.type === 'error') {
          clearTimeout(safety);
          pendingScrapes.delete(requestId);
          pending.reject(new Error(msg.error || 'Scrape error'));
        }
      },
    );
    port.onDisconnect.addListener(() => {
      if (pendingScrapes.has(requestId)) {
        clearTimeout(safety);
        pendingScrapes.delete(requestId);
        pending.reject(new Error('Content script ngắt kết nối.'));
      }
    });
  });

  chrome.runtime.onMessage.addListener((msg: RuntimeMsg, _sender, sendResponse) => {
    if (!msg?.type) return;

    if (msg.type === 'SCRAPE_PROGRESS') {
      const payload = (msg.payload || {}) as { messagesSoFar?: number; phase?: string; repliesSoFar?: number };
      if (lastProgress.phase === 'scrape' || lastProgress.phase === 'starting' || lastProgress.phase === 'replies') {
        const phase = payload.phase === 'replies' ? 'replies' : 'scrape';
        broadcast({
          ...lastProgress,
          phase,
          messagesSoFar: payload.messagesSoFar,
          repliesSoFar: payload.repliesSoFar,
        });
      }
      return;
    }

    if (msg.type === 'GET_INGEST_STATUS') {
      sendResponse({ ok: true, progress: lastProgress });
      return;
    }

    if (msg.type === 'FIND_TEAMS_TAB') {
      findTeamsTab()
        .then(tab => sendResponse({ ok: true, tabId: tab.id, url: tab.url, title: tab.title }))
        .catch(e => sendResponse({ ok: false, error: (e as Error).message }));
      return true;
    }

    if (msg.type === 'LIST_TEAMS_CONVERSATIONS') {
      (async () => {
        const tab = await findTeamsTab();
        await ensureContentScript(tab.id!);
        const quick = msg.quick === true;
        return sendMessageToTab(tab.id!, { type: quick ? 'LIST_CONVERSATIONS_QUICK' : 'LIST_CONVERSATIONS' });
      })()
        .then(sendResponse)
        .catch(e => sendResponse({ ok: false, error: (e as Error).message }));
      return true;
    }

    if (msg.type === 'INGEST') {
      handleIngest({
        conversationIds: Array.isArray(msg.conversationIds) ? (msg.conversationIds as string[]) : undefined,
        current: msg.current === true,
        incremental: msg.incremental !== false,
      }).then(sendResponse);
      return true;
    }

    if (msg.type === 'ENRICH_CHANNEL_THREADS') {
      (async () => {
        const conversationId = String(msg.conversationId || '');
        if (!conversationId) {
          sendResponse({ ok: false, error: 'Thiếu conversationId' });
          return;
        }
        const tab = await findTeamsTab();
        await ensureContentScript(tab.id!);
        const resp = await sendMessageToTab<{
          ok?: boolean;
          parents?: Record<string, string>;
          count?: number;
          error?: string;
        }>(tab.id!, { type: 'GET_THREAD_PARENTS', conversationId });
        const parents = resp?.parents || {};
        const rows = await exportMessages(conversationId);
        const patched = [];
        const isChannel = /@thread\.(tacv2|skype)$/i.test(conversationId);
        for (const m of rows) {
          const p = parents[m.messageId];
          let changed = false;
          if (p && p !== m.messageId && (m.replyToId !== p || m.threadId !== p)) {
            m.replyToId = p;
            m.threadId = p;
            changed = true;
          }
          if (isChannel && m.kind !== 'channel') {
            m.kind = 'channel';
            changed = true;
          }
          if (changed) patched.push(m);
        }
        if (patched.length) await upsertMessages(patched);
        const conv = await getConversation(conversationId);
        if (conv && isChannel && conv.kind !== 'channel') {
          conv.kind = 'channel';
          await putConversation(conv);
        }
        sendResponse({ ok: true, patched: patched.length, mapped: Object.keys(parents).length });
      })().catch(e => sendResponse({ ok: false, error: (e as Error).message }));
      return true;
    }

    if (msg.type === 'STOP_INGEST') {
      ingestAbort?.abort();
      findTeamsTab()
        .then(tab => sendMessageToTab(tab.id!, { type: 'STOP_SCRAPE' }))
        .catch(() => {
          /* ignore */
        });
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'SEARCH') {
      searchArchive((msg.query || {}) as SearchQuery)
        .then(sendResponse)
        .catch(e => sendResponse({ error: (e as Error).message }));
      return true;
    }

    if (msg.type === 'LIST_ARCHIVE') {
      Promise.all([listConversations(), stats()])
        .then(([conversations, s]) => {
          sendResponse({ ok: true, conversations, stats: s });
        })
        .catch(e => sendResponse({ ok: false, error: (e as Error).message }));
      return true;
    }

    if (msg.type === 'DELETE_CONVERSATION') {
      const id = String(msg.conversationId || '');
      if (!id) {
        sendResponse({ ok: false, error: 'Thiếu conversationId' });
        return;
      }
      deleteConversation(id)
        .then(() => sendResponse({ ok: true }))
        .catch(e => sendResponse({ ok: false, error: (e as Error).message }));
      return true;
    }

    if (msg.type === 'CLEAR_ARCHIVE') {
      clearAll()
        .then(() => sendResponse({ ok: true }))
        .catch(e => sendResponse({ ok: false, error: (e as Error).message }));
      return true;
    }

    if (msg.type === 'EXPORT_JSONL') {
      (async () => {
        const conversationId = typeof msg.conversationId === 'string' ? msg.conversationId : undefined;
        const rows = await exportMessages(conversationId);
        const body = rows.map(r => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');
        const conv = conversationId ? await getConversation(conversationId) : undefined;
        const filename = archiveJsonlName(conv?.name || conversationId || 'all', conversationId);
        const id = await downloadText(filename, body);
        sendResponse({ ok: true, downloadId: id, count: rows.length });
      })().catch(e => sendResponse({ ok: false, error: (e as Error).message }));
      return true;
    }
  });
});
