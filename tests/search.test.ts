import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArchivedMessage } from '../src/types/archive';
import { CHANNEL, CHAT, msg } from './fixtures';

let store: ArchivedMessage[] = [];

vi.mock('../src/archive/db', async () => {
  const { channelThreadId } = await import('../src/archive/thread');
  const iterateMessages = async (conversationId: string | undefined, visit: (m: ArchivedMessage) => void) => {
    for (const m of store) if (!conversationId || m.conversationId === conversationId) visit(m);
  };
  return {
    iterateMessages,
    indexConversationThreads: async (conversationId: string) => {
      const map = new Map<string, ArchivedMessage[]>();
      await iterateMessages(conversationId, m => {
        const tid = channelThreadId(m);
        map.set(tid, [...(map.get(tid) || []), m]);
      });
      return map;
    },
  };
});

const { makeSnippet, searchArchive } = await import('../src/search/query');

describe('makeSnippet', () => {
  it('returns empty for empty text', () => {
    expect(makeSnippet('', ['a'])).toBe('');
  });

  it('truncates long text when there is no match', () => {
    const long = 'x'.repeat(400);
    expect(makeSnippet(long, [])).toBe('x'.repeat(280) + '…');
    expect(makeSnippet(long, ['zz'])).toBe('x'.repeat(280) + '…');
  });

  it('centres on the earliest token match with ellipses', () => {
    const text = 'a'.repeat(200) + 'NGÂN SÁCH' + 'b'.repeat(200);
    const s = makeSnippet(text, ['ngân sách'], 10);
    expect(s.startsWith('…')).toBe(true);
    expect(s.endsWith('…')).toBe(true);
    expect(s).toContain('NGÂN SÁCH');
    expect(s.length).toBe(22);
  });
});

describe('searchArchive', () => {
  beforeEach(() => {
    store = [
      msg({ id: 'c1', author: 'An', timestamp: '2026-01-01T00:00:00Z', text: 'Gửi báo cáo ngân sách' }),
      msg({ id: 'c2', author: 'Bình', timestamp: '2026-01-02T00:00:00Z', text: 'Đã nhận báo cáo' }),
      msg({ id: 'c3', author: 'Ngân Hà', timestamp: '2026-01-03T00:00:00Z', text: 'Chào mọi người' }),
      msg({ id: 'sys', author: 'System', timestamp: '2026-01-04T00:00:00Z', text: 'báo cáo được ghim', system: true }),
      msg(
        { id: 'p1', author: 'Lan', subject: 'Kế hoạch', timestamp: '2026-02-01T00:00:00Z', text: 'Bài đăng' },
        CHANNEL,
      ),
      msg(
        { id: 'p2', threadId: 'p1', author: 'Minh', timestamp: '2026-02-01T01:00:00Z', text: 'Tôi gửi báo cáo' },
        CHANNEL,
      ),
      msg({ id: 'p3', threadId: 'p1', author: 'Lan', timestamp: '2026-02-01T02:00:00Z', text: 'Cảm ơn' }, CHANNEL),
    ];
  });

  it('requires every token to match (case-insensitive)', async () => {
    const r = await searchArchive({ q: 'BÁO CÁO ngân' });
    expect(r.hits.map(h => h.message.messageId)).toEqual(['c1']);
  });

  it('ignores one-letter tokens and separators', async () => {
    const r = await searchArchive({ q: 'a, ngân;  sách' });
    expect(r.hits.map(h => h.message.messageId)).toEqual(['c1']);
  });

  it('hides system messages unless asked', async () => {
    const without = await searchArchive({ q: 'ghim' });
    expect(without.total).toBe(0);
    const withSys = await searchArchive({ q: 'ghim', includeSystem: true });
    expect(withSys.hits.map(h => h.message.messageId)).toEqual(['sys']);
  });

  it('ranks author matches above text matches', async () => {
    const r = await searchArchive({ q: 'ngân' });
    expect(r.hits.map(h => h.message.messageId)).toEqual(['c3', 'c1']);
  });

  it('filters by author, conversation and date range', async () => {
    expect((await searchArchive({ q: 'báo cáo', author: 'bình' })).hits.map(h => h.message.messageId)).toEqual(['c2']);
    expect(
      (await searchArchive({ q: 'báo cáo', conversationId: CHANNEL.id })).hits.map(h => h.message.messageId),
    ).toEqual(['p2']);
    const ranged = await searchArchive({
      q: 'báo cáo',
      startMs: Date.parse('2026-01-02T00:00:00Z'),
      endMs: Date.parse('2026-01-31T00:00:00Z'),
    });
    expect(ranged.hits.map(h => h.message.messageId)).toEqual(['c2']);
  });

  it('returns a channel hit with its whole thread, root first', async () => {
    const r = await searchArchive({ q: 'gửi báo cáo', conversationId: CHANNEL.id });
    expect(r.threads).toHaveLength(1);
    const [t] = r.threads;
    expect(t.root?.messageId).toBe('p1');
    expect(t.messages.map(m => m.messageId)).toEqual(['p1', 'p2', 'p3']);
    expect(t.hits.map(h => h.message.messageId)).toEqual(['p2']);
    expect(t.replyCount).toBe(2);
  });

  it('pages results with limit and offset', async () => {
    const all = await searchArchive({ q: 'báo cáo' });
    expect(all.total).toBe(3);
    const page = await searchArchive({ q: 'báo cáo', limit: 1, offset: 1 });
    expect(page.total).toBe(3);
    expect(page.threads).toHaveLength(1);
    expect(page.threads[0].root?.messageId).toBe(all.threads[1].root?.messageId);
  });

  it('lists everything newest-first-by-score when the query is empty', async () => {
    const r = await searchArchive({ q: '', conversationId: CHAT.id });
    expect(r.total).toBe(3);
  });
});
