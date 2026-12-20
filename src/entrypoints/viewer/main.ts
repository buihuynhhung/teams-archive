import { exportMessages, listConversations } from '../../archive/db';
import { clusterChannelThreads, isChannelId, isChannelMessage, type ChannelThread } from '../../archive/thread';
import { searchArchive } from '../../search/query';
import type { ArchivedConversation, ArchivedMessage } from '../../types/archive';
import type { ConversationKind } from '../../types/shared';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const APP_VERSION = chrome.runtime.getManifest().version;

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function highlight(text: string, q: string): string {
  const tokens = q
    .toLowerCase()
    .split(/\s+/)
    .filter(t => t.length >= 2);
  let out = escapeHtml(text || '');
  for (const t of tokens) {
    const re = new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    out = out.replace(re, '<mark>$1</mark>');
  }
  return out;
}

function initials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/).slice(0, 2);
  return parts.map(p => p[0]?.toUpperCase() || '').join('') || '?';
}

function kindLabel(kind: ConversationKind): string {
  if (kind === 'channel') return 'channel';
  if (kind === 'group') return 'nhóm';
  if (kind === 'meeting') return 'họp';
  return 'chat';
}

function fmtTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function fmtDay(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function filesLine(m: ArchivedMessage): string {
  if (!m.attachments.length) return '';
  return `<div class="files">${m.attachments
    .map(a => {
      const label = escapeHtml(a.label);
      return a.href ? `<a href="${escapeHtml(a.href)}" target="_blank" rel="noreferrer">${label}</a>` : label;
    })
    .join(' · ')}</div>`;
}

function bodyHtml(m: ArchivedMessage, q: string): string {
  const subject = m.subject ? `<div class="subject">${highlight(m.subject, q)}</div>` : '';
  return `${subject}<div class="body">${highlight(m.text || '', q)}</div>${filesLine(m)}`;
}

let conversations: ArchivedConversation[] = [];
let selectedId: string | null = null;
let lastSelectedId: string | null = null;
let loaded: ArchivedMessage[] = [];
let loadedFor: string | null = null;
let clustered: ChannelThread[] | null = null;
let query = '';
let matchIds = new Set<string>();
let expanded = new Set<string>();
const enriched = new Set<string>();
const replyHtmlCache = new Map<string, string>();

function renderConvList() {
  const filter = ($('convFilter') as HTMLInputElement).value.trim().toLowerCase();
  const rows = conversations.filter(c => !filter || `${c.name} ${c.kind}`.toLowerCase().includes(filter));
  $('convList').innerHTML =
    rows
      .map(
        c => `
    <div class="conv${c.id === selectedId ? ' active' : ''}" data-id="${escapeHtml(c.id)}">
      <div class="avatar">${escapeHtml(initials(c.name))}</div>
      <div>
        <div class="name">${escapeHtml(c.name || '(không tên)')}<span class="kind">${kindLabel(c.kind)}</span></div>
        <div class="meta">${c.messageCount} tin</div>
      </div>
    </div>
  `,
      )
      .join('') || `<div class="empty-pane">Chưa có hội thoại trong kho.</div>`;
}

function renderChat(messages: ArchivedMessage[]) {
  const pane = $('pane');
  const parts: string[] = [];
  let lastDay = '';
  for (const m of messages) {
    const dk = dayKey(m.timestampMs);
    if (dk !== lastDay) {
      lastDay = dk;
      parts.push(`<div class="day"><span>${escapeHtml(fmtDay(m.timestampMs))}</span></div>`);
    }
    const matched = matchIds.has(m.id);
    parts.push(`
      <div class="chat-row" id="${escapeHtml(m.id)}">
        <div class="bubble${matched ? ' is-match' : ''}">
          <span class="who">${escapeHtml(m.author)}</span>
          <span class="when">${escapeHtml(fmtTime(m.timestamp))}</span>
          ${m.replyToText ? `<div class="quote">${escapeHtml(m.replyToAuthor || '')}: ${escapeHtml(m.replyToText)}</div>` : ''}
          ${bodyHtml(m, query)}
        </div>
      </div>
    `);
  }
  pane.innerHTML = parts.join('') || `<div class="empty-pane">Hội thoại trống.</div>`;
}

function repliesMarkup(replies: ArchivedMessage[]): string {
  return replies
    .map(
      r => `
    <div class="reply${matchIds.has(r.id) ? ' is-match' : ''}" id="${escapeHtml(r.id)}">
      <span class="who">${escapeHtml(r.author)}</span>
      <span class="when">${escapeHtml(fmtTime(r.timestamp))}</span>
      ${bodyHtml(r, query)}
    </div>
  `,
    )
    .join('');
}

function renderChannel(threads: ChannelThread[]) {
  const pane = $('pane');
  const parts: string[] = [];
  let lastDay = '';
  for (const t of threads) {
    const m = t.root;
    const dk = dayKey(m.timestampMs || 0);
    if (dk !== lastDay) {
      lastDay = dk;
      parts.push(`<div class="day"><span>${escapeHtml(fmtDay(m.timestampMs || 0))}</span></div>`);
    }
    const threadMatch = matchIds.has(m.id) || t.replies.some(r => matchIds.has(r.id));
    const open = expanded.has(m.messageId) || threadMatch;
    if (threadMatch) expanded.add(m.messageId);
    // Replies stay off the date timeline. Only inject HTML when the thread is open.
    const replyBlock = t.replies.length
      ? `<button type="button" class="reply-toggle" data-thread="${escapeHtml(m.messageId)}">${t.replies.length} trả lời</button>
         <div class="replies" data-thread="${escapeHtml(m.messageId)}" ${open ? '' : 'hidden'}>${open ? repliesMarkup(t.replies) : ''}</div>`
      : '';
    parts.push(`
      <article class="post${matchIds.has(m.id) ? ' is-match' : ''}" id="${escapeHtml(m.id)}" data-thread="${escapeHtml(m.messageId)}">
        <span class="who">${escapeHtml(m.author)}</span>
        <span class="when">${escapeHtml(fmtTime(m.timestamp))}</span>
        ${bodyHtml(m, query)}
        ${replyBlock}
      </article>
    `);
  }
  const nested = threads.reduce((n, t) => n + t.replies.length, 0);
  const hint =
    nested === 0
      ? `<div class="empty-pane">Chưa gom được reply vào thread. Hãy để tab Teams web mở, reload extension, rồi chọn lại channel này (hoặc lưu lại channel từ Side Panel).</div>`
      : '';
  pane.innerHTML = hint + parts.join('') || `<div class="empty-pane">Channel trống.</div>`;
}

function isChannelConv(id: string | null): boolean {
  if (!id) return false;
  const conv = conversations.find(c => c.id === id);
  return conv?.kind === 'channel' || isChannelId(id) || loaded.some(isChannelMessage);
}

function renderPane() {
  const pane = $('pane');
  if (!selectedId) {
    pane.replaceChildren();
    pane.innerHTML = `<div class="empty-pane">Chọn chat hoặc channel ở cột trái, hoặc tìm ở trên.</div>`;
    return;
  }
  if (isChannelConv(selectedId)) {
    if (!clustered) clustered = clusterChannelThreads(loaded);
    renderChannel(clustered);
  } else {
    renderChat(loaded);
  }
}

async function openConversation(id: string, scrollToId?: string) {
  selectedId = id;
  lastSelectedId = id;
  const conv = conversations.find(c => c.id === id);
  $('title').textContent = conv?.name || 'Hội thoại';
  renderConvList();
  if (loadedFor !== id) {
    loaded = await exportMessages(id);
    loadedFor = id;
    clustered = isChannelConv(id) ? clusterChannelThreads(loaded) : null;
    replyHtmlCache.clear();
  } else if (isChannelConv(id) && !clustered) {
    clustered = clusterChannelThreads(loaded);
  }
  if (isChannelConv(id) && clustered && !enriched.has(id)) {
    const nested = clustered.reduce((n, t) => n + t.replies.length, 0);
    if (nested === 0) {
      enriched.add(id);
      try {
        const res = (await chrome.runtime.sendMessage({ type: 'ENRICH_CHANNEL_THREADS', conversationId: id })) as {
          patched?: number;
        };
        if (res?.patched) {
          loaded = await exportMessages(id);
          loadedFor = id;
          clustered = clusterChannelThreads(loaded);
        }
      } catch {
        /* Teams tab not open */
      }
    }
  }
  const replyN = clustered?.reduce((n, t) => n + t.replies.length, 0) ?? 0;
  const postN = clustered?.length ?? loaded.length;
  $('subtitle').textContent = isChannelConv(id)
    ? `${postN} bài viết · ${replyN} trả lời đã gom vào thread · bản ${APP_VERSION}`
    : `${conv?.messageCount ?? 0} tin · ${kindLabel(conv?.kind || 'chat')} · bản ${APP_VERSION}`;
  renderPane();
  if (scrollToId) {
    const msg = loaded.find(m => m.id === scrollToId);
    if (msg && clustered) {
      const thread = clustered.find(t => t.root.id === scrollToId || t.replies.some(r => r.id === scrollToId));
      if (thread) {
        expanded.add(thread.root.messageId);
        const box = document.querySelector(
          `.replies[data-thread="${CSS.escape(thread.root.messageId)}"]`,
        ) as HTMLElement | null;
        if (box) {
          if (!box.childElementCount) box.innerHTML = repliesMarkup(thread.replies);
          box.hidden = false;
        }
      }
    }
    requestAnimationFrame(() => {
      document.getElementById(scrollToId)?.scrollIntoView({ block: 'center' });
    });
  } else {
    $('pane').scrollTop = $('pane').scrollHeight;
  }
}

function renderSearchResults(
  threads: { root: ArchivedMessage | null; messages: ArchivedMessage[]; hits: { message: ArchivedMessage }[] }[],
  total: number,
) {
  $('searchBar').hidden = false;
  $('searchMeta').textContent = `${total} kết quả`;
  $('title').textContent = `Tìm: ${query}`;
  $('subtitle').textContent = 'Bấm một kết quả để mở đúng hội thoại / thread';
  if (selectedId) lastSelectedId = selectedId;
  selectedId = null;
  renderConvList();
  const pane = $('pane');
  if (!threads.length) {
    pane.innerHTML = `<div class="empty-pane">Không có kết quả.</div>`;
    return;
  }
  pane.innerHTML = threads
    .map(t => {
      const m = t.hits[0]?.message || t.root;
      if (!m) return '';
      const snippet = (t.hits[0]?.message.text || m.text || '').slice(0, 280);
      return `<div class="result" data-conv="${escapeHtml(m.conversationId)}" data-msg="${escapeHtml(m.id)}" data-thread="${escapeHtml(m.threadId || m.replyToId || m.messageId)}">
      <div class="where">${escapeHtml(m.conversationName)} · ${kindLabel(m.kind)}</div>
      <div class="who">${escapeHtml(m.author)} <span class="when">${escapeHtml(fmtTime(m.timestamp))}</span></div>
      ${m.subject ? `<div class="subject">${highlight(m.subject, query)}</div>` : ''}
      <div class="body">${highlight(snippet, query)}</div>
    </div>`;
    })
    .join('');
}

async function runSearch() {
  query = ($('q') as HTMLInputElement).value.trim();
  matchIds = new Set();
  if (!query) {
    $('searchBar').hidden = true;
    if (selectedId) await openConversation(selectedId);
    else renderPane();
    return;
  }
  const res = await searchArchive({ q: query, includeSystem: true, limit: 40 });
  for (const t of res.threads) for (const h of t.hits) matchIds.add(h.message.id);
  renderSearchResults(res.threads, res.total);
}

$('convList').addEventListener('click', e => {
  const row = (e.target as HTMLElement).closest('.conv') as HTMLElement | null;
  if (!row?.dataset.id) return;
  query = '';
  ($('q') as HTMLInputElement).value = '';
  matchIds = new Set();
  $('searchBar').hidden = true;
  void openConversation(row.dataset.id);
});

$('convFilter').addEventListener('input', renderConvList);

$('q').addEventListener('keydown', e => {
  if (e.key === 'Enter') void runSearch();
});

$('btnClearSearch').addEventListener('click', () => {
  ($('q') as HTMLInputElement).value = '';
  query = '';
  matchIds = new Set();
  expanded = new Set();
  $('searchBar').hidden = true;
  const pane = $('pane');
  pane.replaceChildren();
  const restore = selectedId || lastSelectedId;
  if (restore) {
    void openConversation(restore);
  } else {
    $('title').textContent = 'Chọn một hội thoại';
    pane.innerHTML = `<div class="empty-pane">Chọn chat hoặc channel ở cột trái, hoặc tìm ở trên.</div>`;
  }
});

$('pane').addEventListener('click', e => {
  const t = e.target as HTMLElement;
  const toggle = t.closest('.reply-toggle') as HTMLElement | null;
  if (toggle?.dataset.thread) {
    const id = toggle.dataset.thread;
    const box = toggle.parentElement?.querySelector('.replies') as HTMLElement | null;
    if (!box) return;
    if (box.hidden) {
      if (!box.childElementCount) {
        const thread = clustered?.find(x => x.root.messageId === id);
        box.innerHTML = thread ? repliesMarkup(thread.replies) : '';
      }
      box.hidden = false;
      expanded.add(id);
    } else {
      box.hidden = true;
      expanded.delete(id);
    }
    return;
  }
  const result = t.closest('.result') as HTMLElement | null;
  if (result?.dataset.conv) {
    if (result.dataset.thread) expanded.add(result.dataset.thread);
    void openConversation(result.dataset.conv, result.dataset.msg);
  }
});

async function boot() {
  $('subtitle').textContent = `Kho local trên máy này · bản ${APP_VERSION}`;
  conversations = await listConversations();
  renderConvList();
  const params = new URLSearchParams(location.search);
  const open = params.get('c');
  if (open) await openConversation(open);
}

void boot();
