import { buildArchivePdf } from '../../archive/pdf';
import { clearAll, exportMessages, listConversations, stats } from '../../archive/db';
import { archiveExportName } from '../../utils/filename';
import type { ArchivedConversation, IngestProgress } from '../../types/archive';
import type { ConversationKind, ConversationSummary } from '../../types/shared';

type RuntimeResp = Record<string, unknown>;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function send<T = RuntimeResp>(msg: Record<string, unknown>): Promise<T> {
  return chrome.runtime.sendMessage(msg) as Promise<T>;
}

function kindLabel(kind: ConversationKind): string {
  if (kind === 'channel') return 'channel';
  if (kind === 'group') return 'nhóm';
  if (kind === 'meeting') return 'họp';
  return 'chat';
}

function showBanner(text: string, err = false) {
  const el = $('banner');
  if (!text) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.hidden = false;
  el.textContent = text;
  el.classList.toggle('err', err);
}

function showProgress(p: IngestProgress | null) {
  const el = $('progress');
  if (!p || p.phase === 'idle') {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const bits: string[] = [];
  if (p.conversationIndex && p.conversationTotal) {
    bits.push(`${p.conversationIndex}/${p.conversationTotal}`);
  }
  if (p.conversationName) bits.push(p.conversationName);
  if (p.phase === 'scrape') bits.push(`đang tải${p.messagesSoFar ? ` ${p.messagesSoFar} tin` : ''}`);
  if (p.phase === 'replies')
    bits.push(
      `đang lấy reply${p.repliesSoFar != null ? ` ${p.repliesSoFar}` : ''}${p.messagesSoFar ? ` · ${p.messagesSoFar} tin` : ''}`,
    );
  if (p.phase === 'save') bits.push(`đang ghi ${p.messagesSoFar || 0} tin`);
  if (p.phase === 'complete') bits.push(`xong, lưu ${p.saved || 0} tin`);
  if (p.phase === 'error') bits.push(p.error || 'lỗi');
  if (p.phase === 'cancelled') bits.push('đã dừng');
  if (p.phase === 'starting') bits.push('bắt đầu…');
  el.textContent = bits.join(' · ');
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

let teamsConversations: ConversationSummary[] = [];
let archiveConversations: ArchivedConversation[] = [];

function archivedCount(id: string): number {
  return archiveConversations.find(c => c.id === id)?.messageCount || 0;
}

function renderConvList() {
  const filter = ($('convFilter') as HTMLInputElement).value.trim().toLowerCase();
  const root = $('convList');
  const rows = teamsConversations.filter(c => {
    if (!filter) return true;
    return `${c.name} ${c.subtitle || ''} ${c.kind}`.toLowerCase().includes(filter);
  });
  if (rows.length === 0) {
    root.innerHTML = `<div class="empty">Không có hội thoại. Mở Teams web rồi bấm làm mới.</div>`;
    return;
  }
  root.innerHTML = rows
    .map(c => {
      const saved = archivedCount(c.id);
      return `<label class="item">
      <input type="checkbox" data-id="${escapeHtml(c.id)}" />
      <div>
        <div class="name">${escapeHtml(c.name || '(không tên)')}</div>
        <div class="meta">${escapeHtml(c.subtitle || '')}</div>
      </div>
      <div>
        <span class="kind">${kindLabel(c.kind)}</span>
        <div class="meta">${saved ? `${saved} tin đã lưu` : 'chưa lưu'}</div>
      </div>
    </label>`;
    })
    .join('');
}

function fillArchiveSelects() {
  const opts = archiveConversations
    .map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${c.messageCount})</option>`)
    .join('');
  $('exportConv').innerHTML = `<option value="">Chọn một hội thoại…</option>${opts}`;
}

async function refreshArchive() {
  try {
    const [conversations, s] = await Promise.all([listConversations(), stats()]);
    archiveConversations = conversations;
    $('statsLine').textContent = `${s.conversations} hội thoại · ${s.messages} tin nhắn trên máy`;
    fillArchiveSelects();
    renderConvList();
  } catch (e) {
    showBanner(String((e as Error).message || e), true);
  }
}

async function refreshTeamsList() {
  showBanner('Đang đọc danh sách từ tab Teams…');
  const res = await send<{ ok?: boolean; conversations?: ConversationSummary[]; error?: string }>({
    type: 'LIST_TEAMS_CONVERSATIONS',
    quick: true,
  });
  if (!res.ok) {
    showBanner(res.error || 'Không lấy được danh sách', true);
    return;
  }
  teamsConversations = res.conversations || [];
  showBanner(`Đọc được ${teamsConversations.length} hội thoại từ Teams.`);
  renderConvList();
  void send({ type: 'LIST_TEAMS_CONVERSATIONS', quick: false }).then(
    (full: { ok?: boolean; conversations?: ConversationSummary[] }) => {
      if (full?.ok && full.conversations) {
        teamsConversations = full.conversations;
        renderConvList();
      }
    },
  );
}

function selectedIds(): string[] {
  return [...document.querySelectorAll<HTMLInputElement>('#convList input[type=checkbox]:checked')]
    .map(el => el.dataset.id)
    .filter((id): id is string => Boolean(id));
}

function setBusy(busy: boolean) {
  $('btnIngestSelected').toggleAttribute('disabled', busy);
  $('btnIngestCurrent').toggleAttribute('disabled', busy);
  $('btnRefresh').toggleAttribute('disabled', busy);
}

async function ingest(payload: Record<string, unknown>) {
  setBusy(true);
  showBanner('');
  const res = await send<{ ok?: boolean; error?: string; cancelled?: boolean; saved?: number }>({
    type: 'INGEST',
    incremental: ($('incremental') as HTMLInputElement).checked,
    ...payload,
  });
  setBusy(false);
  await refreshArchive();
  if (res.cancelled) showBanner('Đã dừng.');
  else if (!res.ok) showBanner(res.error || 'Lưu thất bại', true);
  else showBanner(`Đã ghi ${res.saved || 0} tin vào kho.`);
}

function switchTab(name: string) {
  document.querySelectorAll('.tab').forEach(t => {
    const on = (t as HTMLElement).dataset.tab === name;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $('panel-kho').hidden = name !== 'kho';
  $('panel-backup').hidden = name !== 'backup';
}

document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => switchTab((btn as HTMLElement).dataset.tab || 'kho'));
});
$('btnOpenViewer').addEventListener('click', () => {
  void (async () => {
    const url = `${chrome.runtime.getURL('viewer.html')}?v=0.1.4`;
    const tabs = await chrome.tabs.query({});
    const existing = tabs.find(t => (t.url || '').includes('viewer.html'));
    if (existing?.id) await chrome.tabs.update(existing.id, { url, active: true });
    else await chrome.tabs.create({ url });
  })();
});
$('btnRefresh').addEventListener('click', () => void refreshTeamsList());
$('convFilter').addEventListener('input', renderConvList);
$('btnIngestSelected').addEventListener('click', () => {
  const ids = selectedIds();
  if (!ids.length) {
    showBanner('Hãy chọn ít nhất một chat hoặc channel.', true);
    return;
  }
  void ingest({ conversationIds: ids });
});
$('btnIngestCurrent').addEventListener('click', () => void ingest({ current: true }));
$('btnStop').addEventListener('click', () => void send({ type: 'STOP_INGEST' }));

function selectedFormat(): 'jsonl' | 'pdf' {
  return ($('exportFormat') as HTMLSelectElement).value === 'pdf' ? 'pdf' : 'jsonl';
}

function setExportBusy(busy: boolean) {
  $('btnExportAll').toggleAttribute('disabled', busy);
  $('btnExportOne').toggleAttribute('disabled', busy);
  ($('exportFormat') as HTMLSelectElement).disabled = busy;
}

function showExportProgress(text: string, pct: number) {
  const box = $('exportStatus');
  const fill = $('exportBarFill');
  box.hidden = false;
  $('exportStatusText').textContent = text;
  fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
}

function hideExportProgress() {
  $('exportStatus').hidden = true;
  $('exportBarFill').style.width = '0';
}

async function downloadExport(conversationId?: string) {
  const format = selectedFormat();
  const label = conversationId
    ? archiveConversations.find(c => c.id === conversationId)?.name || conversationId
    : 'all';
  const filename = archiveExportName(label, conversationId, format);
  let blob: Blob;
  let count: number;
  try {
    if (format === 'pdf') {
      const sections = conversationId
        ? [
            {
              conv: archiveConversations.find(c => c.id === conversationId) || {
                id: conversationId,
                name: label,
                kind: 'chat',
              },
              messages: await exportMessages(conversationId),
            },
          ]
        : await Promise.all(
            archiveConversations.map(async c => ({
              conv: c,
              messages: await exportMessages(c.id),
            })),
          );
      count = sections.reduce((n, s) => n + s.messages.length, 0);
      if (!count) throw new Error('Kho trống, không có tin để xuất PDF.');
      setExportBusy(true);
      showExportProgress(`Đang tạo PDF (0/${count}) — vui lòng chờ, đừng đóng cửa sổ.`, 2);
      showBanner('Đang tạo PDF, vui lòng chờ…');
      await new Promise<void>(r => requestAnimationFrame(() => r()));
      const bytes = await buildArchivePdf(sections, p => {
        const pct = p.phase === 'save' ? 95 : Math.max(4, Math.round((p.done / p.total) * 90));
        const label =
          p.phase === 'save'
            ? 'Đang ghi file PDF…'
            : `Đang tạo PDF (${p.done}/${p.total}) — vui lòng chờ, đừng đóng cửa sổ.`;
        showExportProgress(label, pct);
      });
      showExportProgress('Đang lưu file…', 98);
      blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    } else {
      const rows = await exportMessages(conversationId);
      count = rows.length;
      blob = new Blob([rows.map(r => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '')], {
        type: 'application/x-ndjson',
      });
    }
    const url = URL.createObjectURL(blob);
    try {
      await chrome.downloads.download({ url, filename, saveAs: true });
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
    return { count, format };
  } finally {
    setExportBusy(false);
    hideExportProgress();
  }
}

$('btnExportAll').addEventListener('click', async () => {
  try {
    const res = await downloadExport();
    showBanner(`Đã xuất ${res.count} tin (${res.format.toUpperCase()}).`);
  } catch (e) {
    showBanner(String((e as Error).message || e), true);
  }
});
$('btnExportOne').addEventListener('click', async () => {
  const id = ($('exportConv') as HTMLSelectElement).value;
  if (!id) {
    showBanner('Chọn hội thoại cần xuất.', true);
    return;
  }
  try {
    const res = await downloadExport(id);
    showBanner(`Đã xuất ${res.count} tin (${res.format.toUpperCase()}).`);
  } catch (e) {
    showBanner(String((e as Error).message || e), true);
  }
});
$('btnClear').addEventListener('click', async () => {
  if (!confirm('Xóa toàn bộ kho local trên máy này?')) return;
  try {
    await clearAll();
    await refreshArchive();
    showBanner('Đã xóa kho local.');
  } catch (e) {
    showBanner(String((e as Error).message || e), true);
  }
});

chrome.runtime.onMessage.addListener((msg: { type?: string; payload?: IngestProgress }) => {
  if (msg?.type === 'INGEST_PROGRESS' && msg.payload) {
    showProgress(msg.payload);
    if (msg.payload.phase === 'complete' || msg.payload.phase === 'error' || msg.payload.phase === 'cancelled') {
      void refreshArchive();
      setBusy(false);
    }
  }
});

void refreshArchive();
void send<{ progress?: IngestProgress }>({ type: 'GET_INGEST_STATUS' }).then(res => {
  if (res.progress) showProgress(res.progress);
});
void refreshTeamsList().catch(() => {
  /* shown in banner */
});
