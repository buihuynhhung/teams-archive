import { defineContentScript } from 'wxt/sandbox';
import { loadChannelMessages } from '../capture/channel-threads';
import {
  apiScrape,
  discover,
  extractConversationId,
  getIc3Token,
  getSkypeToken,
  listConversationsFromIdb,
  listConversationsFromIdbQuick,
} from '../content/api-client';
import { readReplychainParentMap } from '../content/teams-state';
import { convertApiMessages } from '../content/api-converter';
import { TEAMS_MATCH_PATTERNS } from '../utils/teams-urls';
import type { ConversationKind, ConversationSummary, ExportMessage, ScrapeOptions } from '../types/shared';

type ScrapeRequest = {
  type: 'SCRAPE_TEAMS';
  requestId: string;
  options?: ScrapeOptions & { conversationKind?: ConversationKind };
};

function classifyKind(id: string, list: ConversationSummary[]): ConversationKind {
  return list.find(c => c.id === id)?.kind || 'chat';
}

export default defineContentScript({
  matches: TEAMS_MATCH_PATTERNS,
  runAt: 'document_idle',
  allFrames: true,
  main() {
    const isTop = window.top === window;
    let currentAbort: AbortController | null = null;

    chrome.runtime.onMessage.addListener((msg: { type?: string } & Record<string, unknown>, _sender, sendResponse) => {
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'PING') {
        sendResponse({ ok: true, top: isTop });
        return;
      }

      // Background messages target the top frame (frameId: 0).
      if (!isTop) return;

      if (msg.type === 'GET_THREAD_PARENTS') {
        const conversationId = String(msg.conversationId || '');
        readReplychainParentMap(conversationId)
          .then(map => sendResponse({ ok: true, parents: Object.fromEntries(map), count: map.size }))
          .catch(e => sendResponse({ ok: false, error: String((e as Error)?.message || e) }));
        return true;
      }

      if (msg.type === 'GET_CONV_ID') {
        extractConversationId()
          .then(convId => sendResponse({ convId: convId ?? null }))
          .catch(() => sendResponse({ convId: null }));
        return true;
      }

      if (msg.type === 'LIST_CONVERSATIONS_QUICK') {
        listConversationsFromIdbQuick()
          .then(({ conversations, folders }) => sendResponse({ ok: true, conversations, folders }))
          .catch(e => sendResponse({ ok: false, error: String((e as Error)?.message || e) }));
        return true;
      }

      if (msg.type === 'LIST_CONVERSATIONS') {
        (async () => {
          const skypeToken = await getSkypeToken();
          if (!skypeToken) {
            sendResponse({ ok: false, error: 'no-skype-token' });
            return;
          }
          const ic3Token = await getIc3Token();
          if (!ic3Token) {
            sendResponse({ ok: false, error: 'no-ic3-token' });
            return;
          }
          const { chatServiceUrl } = await discover(skypeToken);
          const { conversations, folders } = await listConversationsFromIdb({ chatServiceUrl, ic3Token });
          sendResponse({ ok: true, conversations, folders });
        })().catch(e => sendResponse({ ok: false, error: String((e as Error)?.message || e) }));
        return true;
      }

      if (msg.type === 'STOP_SCRAPE') {
        if (currentAbort) {
          currentAbort.abort();
          sendResponse({ ok: true, cancelling: true });
        } else {
          sendResponse({ ok: false, reason: 'no-active-scrape' });
        }
        return;
      }

      if (msg.type === 'SCRAPE_TEAMS') {
        const req = msg as ScrapeRequest;
        const options = req.options || {};
        currentAbort = new AbortController();
        const signal = currentAbort.signal;
        const requestId = req.requestId || `${Date.now()}`;

        (async () => {
          const conversationId =
            typeof options.conversationId === 'string' && options.conversationId
              ? options.conversationId
              : await extractConversationId();
          if (!conversationId) {
            sendResponse({
              ok: false,
              error: 'Không xác định được hội thoại. Hãy mở một chat hoặc channel trên Teams.',
            });
            return;
          }

          const ping = (payload: Record<string, unknown>) => {
            try {
              void chrome.runtime.sendMessage({ type: 'SCRAPE_PROGRESS', payload: { conversationId, ...payload } });
            } catch {
              /* popup may be closed */
            }
          };

          let title =
            typeof options.conversationTitle === 'string' && options.conversationTitle.trim()
              ? options.conversationTitle.trim()
              : conversationId;
          let kind: ConversationKind = options.conversationKind || 'chat';
          try {
            const { conversations } = await listConversationsFromIdbQuick();
            const row = conversations.find(c => c.id === conversationId);
            if (row) {
              if (!options.conversationTitle) title = row.name || title;
              kind = row.kind || classifyKind(conversationId, conversations);
            }
          } catch {
            /* title/kind stay as fallbacks */
          }
          if (kind === 'chat' && /@thread\.(tacv2|skype)$/i.test(conversationId)) kind = 'channel';

          const scrapeOpts: ScrapeOptions = {
            includeReplies: true,
            includeReactions: true,
            includeSystem: options.includeSystem !== false,
            startAtISO: options.startAtISO ?? null,
            endAtISO: options.endAtISO ?? null,
          };

          let converted: ExportMessage[];
          let source: 'graph' | 'ic3' | 'api';
          let participants: import('../types/shared').Participant[] = [];
          let memberCount: number | undefined;
          let partialNetwork = false;

          if (kind === 'channel') {
            const channel = await loadChannelMessages({
              conversationId,
              startAtISO: options.startAtISO ?? null,
              signal,
              onProgress: p =>
                ping({
                  phase: p.phase === 'replies' ? 'replies' : 'api-fetch',
                  messagesSoFar: p.messagesSoFar,
                  repliesSoFar: p.repliesSoFar,
                  roots: p.roots,
                }),
            });
            converted = channel.messages;
            source = channel.source;
          } else {
            const apiResult = await apiScrape(
              p => ping({ phase: 'api-fetch', messagesSoFar: p.messagesSoFar, page: p.page }),
              {
                signal,
                startAtISO: options.startAtISO ?? null,
                conversationId,
              },
            );
            if (signal.aborted) {
              sendResponse({ ok: false, cancelled: true });
              return;
            }
            if (!apiResult) {
              sendResponse({
                ok: false,
                error: 'Không đọc được Chat Service API. Đăng nhập lại Teams web rồi thử lại.',
              });
              return;
            }
            converted = convertApiMessages(apiResult.messages, scrapeOpts, apiResult.userId);
            if (Array.isArray(apiResult.participants)) participants = apiResult.participants;
            if (typeof apiResult.memberCount === 'number') memberCount = apiResult.memberCount;
            partialNetwork = Boolean(apiResult.partialNetwork);
            source = 'api';
          }

          if (signal.aborted) {
            sendResponse({ ok: false, cancelled: true });
            return;
          }

          sendResponse({ ok: true, streaming: true });

          const port = chrome.runtime.connect({ name: `scrape-result:${requestId}` });
          port.postMessage({
            type: 'meta',
            meta: {
              title,
              conversationId,
              kind,
              source,
              count: converted.length,
              participants,
              memberCount,
              partial: partialNetwork ? { reason: 'network' } : undefined,
            },
          });

          const BATCH = 200;
          for (let i = 0; i < converted.length; i += BATCH) {
            if (signal.aborted) break;
            const slice = converted.slice(i, i + BATCH).map(m => ({
              ...m,
              contentHtml: undefined,
              avatar: null,
              attachments: (m.attachments || []).map(a => ({
                href: a.href,
                label: a.label,
                type: a.type,
                size: a.size,
              })),
            }));
            port.postMessage({ type: 'messages', messages: slice });
          }
          port.postMessage({
            type: signal.aborted ? 'error' : 'done',
            error: signal.aborted ? 'cancelled' : undefined,
          });
          port.disconnect();
        })()
          .catch(e => {
            if (signal.aborted || (e as Error)?.name === 'AbortError') {
              sendResponse({ ok: false, cancelled: true });
              return;
            }
            sendResponse({ ok: false, error: String((e as Error)?.message || e) });
          })
          .finally(() => {
            currentAbort = null;
          });
        return true;
      }
    });
  },
});
