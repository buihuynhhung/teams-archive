import { describe, expect, it } from 'vitest';
import { newestIso, toArchivedMessage } from '../src/archive/normalize';
import { CHAT, msg } from './fixtures';

describe('toArchivedMessage', () => {
  it('drops messages without an id', () => {
    expect(toArchivedMessage({ text: 'hi' }, CHAT)).toBeNull();
    expect(toArchivedMessage({ id: '   ', text: 'hi' }, CHAT)).toBeNull();
  });

  it('builds a stable composite id and parses the timestamp', () => {
    const m = msg({ id: '42', author: 'An', timestamp: '2026-03-01T08:00:00.000Z', text: 'Xin chào' });
    expect(m.id).toBe(`${CHAT.id}::42`);
    expect(m.messageId).toBe('42');
    expect(m.conversationName).toBe(CHAT.name);
    expect(m.kind).toBe('group');
    expect(m.timestampMs).toBe(Date.parse('2026-03-01T08:00:00.000Z'));
  });

  it('fills safe defaults for missing or malformed fields', () => {
    const m = msg({ id: '1', timestamp: 'not a date' });
    expect(m.author).toBe('[unknown]');
    expect(m.text).toBe('');
    expect(m.subject).toBeUndefined();
    expect(m.timestampMs).toBe(0);
    expect(m.mentions).toEqual([]);
    expect(m.attachments).toEqual([]);
    expect(m.system).toBe(false);
    expect(m.edited).toBe(false);
    expect(m.deleted).toBe(false);
    expect(m.threadId).toBe('1');
  });

  it('uses the reply target as thread id when no thread id is given', () => {
    const m = msg({ id: '2', replyTo: { id: '1', author: 'An', text: 'gốc' } as never });
    expect(m.replyToId).toBe('1');
    expect(m.threadId).toBe('1');
  });

  it('labels attachments from href when the label is missing', () => {
    const m = msg({
      id: '3',
      attachments: [{ href: 'https://x.sharepoint.com/a.pdf' } as never, { label: 'bao-cao.xlsx' } as never],
    });
    expect(m.attachments.map(a => a.label)).toEqual(['https://x.sharepoint.com/a.pdf', 'bao-cao.xlsx']);
  });

  it('puts every searchable field in a lowercase searchText', () => {
    const m = msg({
      id: '4',
      author: 'Bùi Hùng',
      subject: 'Kế Hoạch Q1',
      text: 'Xem File đính kèm',
      mentions: [{ name: 'Chị Lan' }],
      attachments: [{ label: 'Budget.XLSX' } as never],
      replyTo: { id: '9', author: 'Minh', text: 'Câu Hỏi Cũ' } as never,
    });
    for (const part of [
      'bùi hùng',
      'kế hoạch q1',
      'xem file đính kèm',
      'chị lan',
      'budget.xlsx',
      'minh',
      'câu hỏi cũ',
      'nhóm dự án',
    ]) {
      expect(m.searchText).toContain(part);
    }
    expect(m.searchText).toBe(m.searchText.toLowerCase());
  });
});

describe('newestIso', () => {
  it('returns the latest timestamp or undefined', () => {
    expect(newestIso([])).toBeUndefined();
    const list = [
      msg({ id: 'a', timestamp: '2026-01-02T00:00:00Z' }),
      msg({ id: 'b', timestamp: '2026-05-01T00:00:00Z' }),
      msg({ id: 'c', timestamp: '' }),
    ];
    expect(newestIso(list)).toBe('2026-05-01T00:00:00Z');
  });
});
