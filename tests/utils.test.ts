import { describe, expect, it } from 'vitest';
import { archiveExportName, safeFilePart } from '../src/utils/filename';
import { isMicrosoftApiHost, isSharePointFileHost, isTeamsUrl, siteCollectionBase } from '../src/utils/teams-urls';
import { cleanAltText } from '../src/content/text';
import { reactionFallbackLabel, resolveReactionEmoji } from '../src/content/reaction-emoji';

describe('safeFilePart', () => {
  it('replaces characters Windows and Chrome downloads reject', () => {
    expect(safeFilePart('a<b>c:d"e/f\\g|h?i*j@k#l')).toBe('a-b-c-d-e-f-g-h-i-j-k-l');
  });

  it('collapses whitespace, trims dashes and dots, and keeps Vietnamese', () => {
    expect(safeFilePart('  ..Nhóm   dự án.. ')).toBe('Nhóm-dự-án');
  });

  it('falls back to "chat" and respects max length', () => {
    expect(safeFilePart('')).toBe('chat');
    expect(safeFilePart('???')).toBe('chat');
    expect(safeFilePart('abcdefghij', 4)).toBe('abcd');
  });

  it('builds export names with the right extension', () => {
    expect(archiveExportName('Nhóm A', undefined, 'pdf')).toMatch(/^teams-archive-Nhóm-A-[\dT-]+Z\.pdf$/);
    expect(archiveExportName()).toMatch(/^teams-archive-all-.*\.jsonl$/);
  });
});

describe('Teams URL helpers', () => {
  it('detects Teams web-app URLs including proxy suffixes', () => {
    expect(isTeamsUrl('https://teams.microsoft.com/v2/')).toBe(true);
    expect(isTeamsUrl('https://teams.cloud.microsoft/')).toBe(true);
    expect(isTeamsUrl('https://teams.live.com/v2/')).toBe(true);
    expect(isTeamsUrl('https://teams.microsoft.com.mcas.ms/')).toBe(true);
    expect(isTeamsUrl('https://example.com/teams.microsoft.com/')).toBe(false);
    expect(isTeamsUrl(undefined)).toBe(false);
  });

  it('only allows https Microsoft hosts for credentialed calls', () => {
    expect(isMicrosoftApiHost('https://graph.microsoft.com/v1.0/me')).toBe(true);
    expect(isMicrosoftApiHost('https://apac.ng.msg.teams.microsoft.com./x')).toBe(true);
    expect(isMicrosoftApiHost('https://evilmicrosoft.com/')).toBe(false);
    expect(isMicrosoftApiHost('http://graph.microsoft.com/')).toBe(false);
    expect(isMicrosoftApiHost('not a url')).toBe(false);
  });

  it('limits SharePoint hosts to the SharePoint family', () => {
    expect(isSharePointFileHost('https://contoso.sharepoint.com/a.pdf')).toBe(true);
    expect(isSharePointFileHost('https://contoso-my.sharepoint-mil.us/a.pdf')).toBe(true);
    expect(isSharePointFileHost('https://graph.microsoft.com/')).toBe(false);
    expect(isSharePointFileHost('https://evilsharepoint.com/')).toBe(false);
  });

  it('finds the site collection base', () => {
    expect(siteCollectionBase(new URL('https://c.sharepoint.com/sites/Team/Shared/a.docx'))).toBe(
      'https://c.sharepoint.com/sites/Team',
    );
    expect(siteCollectionBase(new URL('https://c-my.sharepoint.com/personal/u_c_com/Documents/a.pdf'))).toBe(
      'https://c-my.sharepoint.com/personal/u_c_com',
    );
    expect(siteCollectionBase(new URL('https://c.sharepoint.com/a.pdf'))).toBe('https://c.sharepoint.com');
  });
});

describe('cleanAltText', () => {
  it('cuts off leaked HTML attributes', () => {
    expect(cleanAltText('https://x/y.png" class="transparent')).toBe('https://x/y.png');
    expect(cleanAltText('pic&quot; data-foo="1"')).toBe('pic');
  });

  it('keeps legitimate quotes and handles empty input', () => {
    expect(cleanAltText('she said "hello"')).toBe('she said "hello"');
    expect(cleanAltText(null)).toBe('');
  });
});

describe('reaction emoji', () => {
  it('maps shortcodes, skin tones, custom ids and codepoints', () => {
    expect(resolveReactionEmoji('like')).toBe('👍');
    expect(resolveReactionEmoji('YES-tone2')).toBe('👍\u{1F3FC}');
    expect(resolveReactionEmoji('heart;0-wus-d1-abc')).toBe('❤️');
    expect(resolveReactionEmoji('2716_heavymultiplicationx')).toBe('✖');
    expect(resolveReactionEmoji('totally-unknown')).toBeNull();
    expect(resolveReactionEmoji('')).toBeNull();
  });

  it('gives a readable fallback label', () => {
    expect(reactionFallbackLabel('Thx;0-wus-d1-abc')).toBe(':thx:');
    expect(reactionFallbackLabel('')).toBe('');
  });
});
