import { describe, expect, it } from 'vitest';
import {
  belongsToThread,
  channelThreadId,
  clusterChannelThreads,
  isChannelId,
  isChannelMessage,
} from '../src/archive/thread';
import { CHANNEL, CHAT, msg } from './fixtures';

const ch = (raw: Parameters<typeof msg>[0]) => msg(raw, CHANNEL);

describe('channel ids', () => {
  it('recognises channel conversation ids', () => {
    expect(isChannelId('19:x@thread.tacv2')).toBe(true);
    expect(isChannelId('19:x@thread.skype')).toBe(true);
    expect(isChannelId('19:x@unq.gbl.spaces')).toBe(false);
    expect(isChannelId(null)).toBe(false);
  });

  it('treats channel kind or channel id as a channel message', () => {
    expect(isChannelMessage(ch({ id: '1' }))).toBe(true);
    expect(isChannelMessage(msg({ id: '1' }, CHAT))).toBe(false);
    expect(isChannelMessage(msg({ id: '1' }, { ...CHAT, id: '19:y@thread.tacv2' }))).toBe(true);
  });
});

describe('channelThreadId', () => {
  it('prefers reply target, then thread id, then own id', () => {
    expect(channelThreadId(ch({ id: '2', replyTo: { id: '1' } as never }))).toBe('1');
    expect(channelThreadId(ch({ id: '2', threadId: '1' }))).toBe('1');
    expect(channelThreadId(ch({ id: '1', threadId: '1' }))).toBe('1');
    expect(channelThreadId(ch({ id: '1' }))).toBe('1');
  });

  it('belongsToThread matches the root and its replies', () => {
    expect(belongsToThread(ch({ id: '1' }), '1')).toBe(true);
    expect(belongsToThread(ch({ id: '2', threadId: '1' }), '1')).toBe(true);
    expect(belongsToThread(ch({ id: '3', threadId: '9' }), '1')).toBe(false);
  });
});

describe('clusterChannelThreads', () => {
  it('groups replies under their root, oldest first', () => {
    const root = ch({ id: 'r', timestamp: '2026-01-01T00:00:00Z', text: 'Bài gốc' });
    const late = ch({ id: 'b', threadId: 'r', timestamp: '2026-01-01T02:00:00Z', text: 'sau' });
    const early = ch({ id: 'a', threadId: 'r', timestamp: '2026-01-01T01:00:00Z', text: 'trước' });
    const other = ch({ id: 's', timestamp: '2026-01-02T00:00:00Z', text: 'Bài khác' });
    const threads = clusterChannelThreads([late, other, root, early]);
    expect(threads.map(t => t.root.messageId)).toEqual(['r', 's']);
    expect(threads[0].replies.map(m => m.messageId)).toEqual(['a', 'b']);
    expect(threads[1].replies).toEqual([]);
  });

  it('follows reply chains to the top-level post', () => {
    const root = ch({ id: 'r', timestamp: '2026-01-01T00:00:00Z' });
    const r1 = ch({ id: 'x', threadId: 'r', timestamp: '2026-01-01T01:00:00Z' });
    const r2 = ch({ id: 'y', replyTo: { id: 'x' } as never, timestamp: '2026-01-01T02:00:00Z' });
    const threads = clusterChannelThreads([root, r1, r2]);
    expect(threads).toHaveLength(1);
    expect(threads[0].replies.map(m => m.messageId)).toEqual(['x', 'y']);
  });

  it('builds a synthetic root when the parent post is not archived', () => {
    const reply = ch({
      id: 'z',
      threadId: 'missing',
      author: 'Lan',
      timestamp: '2026-01-03T00:00:00Z',
      text: 'trả lời',
      replyTo: { id: 'missing', author: 'Minh', text: 'Bài gốc đã mất' } as never,
    });
    const [thread] = clusterChannelThreads([reply]);
    expect(thread.root.messageId).toBe('missing');
    expect(thread.root.author).toBe('Minh');
    expect(thread.root.text).toBe('Bài gốc đã mất');
    expect(thread.replies.map(m => m.messageId)).toEqual(['z']);
  });

  it('attaches an orphan reply to a post whose text matches its quote', () => {
    const root = ch({ id: 'r', timestamp: '2026-01-01T00:00:00Z', text: 'Họp kế hoạch quý vào thứ Hai tuần sau' });
    const orphan = ch({
      id: 'o',
      timestamp: '2026-01-01T03:00:00Z',
      text: 'Ok anh',
      replyTo: { author: 'An', text: 'Họp kế hoạch quý vào thứ Hai tuần sau' } as never,
    });
    const threads = clusterChannelThreads([root, orphan]);
    expect(threads).toHaveLength(1);
    expect(threads[0].replies.map(m => m.messageId)).toEqual(['o']);
  });

  it('does not loop forever on a parent cycle', () => {
    const a = ch({ id: 'a', threadId: 'b' });
    const b = ch({ id: 'b', threadId: 'a' });
    expect(() => clusterChannelThreads([a, b])).not.toThrow();
  });
});
