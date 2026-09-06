import { defineConfig } from 'wxt';
import { API_FETCH_PATTERNS, TEAMS_MATCH_PATTERNS } from './src/utils/teams-urls';

export default defineConfig({
  srcDir: 'src',
  extensionApi: 'chrome',
  runner: { disabled: true },
  manifest: {
    name: 'Teams Archive',
    description: 'Lưu chat và channel Microsoft Teams trên máy để tìm lại sau.',
    minimum_chrome_version: '116',
    permissions: ['storage', 'scripting', 'sidePanel', 'downloads', 'tabs'],
    host_permissions: [...TEAMS_MATCH_PATTERNS, ...API_FETCH_PATTERNS],
    action: {
      default_title: 'Teams Archive',
      default_icon: {
        16: 'icons/icon-16.png',
        32: 'icons/icon-32.png',
        48: 'icons/icon-48.png',
        128: 'icons/icon-128.png',
      },
    },
    icons: {
      16: 'icons/icon-16.png',
      32: 'icons/icon-32.png',
      48: 'icons/icon-48.png',
      128: 'icons/icon-128.png',
    },
  },
});
