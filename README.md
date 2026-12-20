<div align="center">

<img src="store/assets/icon-128.png" alt="Teams Archive" width="96" height="96" />

# Teams Archive

**Keep your Microsoft Teams conversations. Search them anytime, right on your own computer.**

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/ohommobhipidoobgjdegehjjjeacpogi?label=Chrome%20Web%20Store&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/teams-archive/ohommobhipidoobgjdegehjjjeacpogi)
[![CI](https://github.com/buihuynhhung/teams-archive/actions/workflows/ci.yml/badge.svg)](https://github.com/buihuynhhung/teams-archive/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-4285F4?logo=googlechrome&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Built with WXT](https://img.shields.io/badge/built%20with-WXT-67D55E)
[![Tested with Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)](tests/)
[![Code style: Prettier](https://img.shields.io/badge/code%20style-Prettier-F7B93E?logo=prettier&logoColor=black)](https://prettier.io)

**English** · [Tiếng Việt](README.vi.md)

<a href="https://chromewebstore.google.com/detail/teams-archive/ohommobhipidoobgjdegehjjjeacpogi"><b>⬇️ Install from the Chrome Web Store</b></a>

</div>

---

Teams Archive is a Chrome extension that saves your Microsoft Teams web chats and channels into a local archive inside your browser. Browse them in a Teams-like viewer, search across everything you have saved, and export backups as JSONL or PDF. Nothing ever leaves your machine.

<p align="center">
  <img src="store/assets/screenshot-viewer-1280x800.png" alt="Search viewer with conversation list and threaded messages" width="760" />
</p>

## Highlights

- 🔒 **Private by design.** Data lives in your Chrome profile. No backend, no analytics, no remote code.
- 💬 **Chats and channels.** 1:1 chats, group chats, meeting chats and team channels, with authors, timestamps, subjects, mentions and attachment links.
- 🧵 **Real threads.** Channel posts are saved together with their replies and shown as threads.
- ⚡ **Incremental sync.** Later saves only fetch what is new, and batch saves are paced to stay clear of rate limits.
- 🔎 **Fast local search.** Search text, authors, subjects and file names. Channel results are grouped by thread.
- 📦 **Backups you own.** Export one conversation or the whole archive as JSONL, or as a readable PDF.

## How it works

The extension runs as you, inside the Teams tab you are already signed in to. It reads only conversations you can already see, using Microsoft's own Chat Service and Graph endpoints, and stores them in the extension's IndexedDB on this device.

```
Teams web tab ──(your session)──▶ Teams Archive ──▶ IndexedDB (this Chrome profile)
                                        │
                                        ├──▶ Search viewer
                                        └──▶ JSONL / PDF export (local download)
```

## Getting started

### From the Chrome Web Store (recommended)

1. Install [Teams Archive](https://chromewebstore.google.com/detail/teams-archive/ohommobhipidoobgjdegehjjjeacpogi).
2. Open [Teams on the web](https://teams.microsoft.com) and sign in.
3. Click the Teams Archive icon. The side panel opens next to Teams.

### From a release zip

Download the latest zip from [Releases](https://github.com/buihuynhhung/teams-archive/releases), unzip it, then load the folder with **Load unpacked** in `chrome://extensions` (Developer mode on).

### From source

**Requirements:** Chrome 116+, Node.js 22+, [pnpm](https://pnpm.io).

```bash
git clone https://github.com/buihuynhhung/teams-archive.git
cd teams-archive
pnpm install
pnpm build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick the `.output/chrome-mv3` folder.
3. Open [Teams on the web](https://teams.microsoft.com) and sign in.
4. Click the Teams Archive icon. The side panel opens next to Teams.

## Usage

<img src="store/assets/screenshot-sidepanel-1280x800.png" alt="Side panel with conversation list" width="420" align="right" />

The interface is currently in Vietnamese. English translations are in brackets.

1. **Kho** [Archive] tab: click **Làm mới danh sách Teams** [Refresh list], tick the chats and channels you want, then **Lưu các mục đã chọn** [Save selected]. Or just **Lưu hội thoại đang mở** [Save the open conversation].
2. Keep **Chỉ lấy tin mới hơn lần lưu trước** [Only fetch messages newer than the last save] on for incremental sync.
3. Click **Mở trang tìm kiếm** [Open search page] to browse and search your archive in a full-page viewer.
4. **Sao lưu** [Backup] tab: export JSONL or PDF, for one conversation or the whole archive.

<br clear="right" />

## Privacy

- No data is sent to the developer or any third party.
- Exports are plain files downloaded to your computer.
- You can wipe the whole local archive from the Backup tab at any time.

Full policy: [buihuynhhung.github.io/teams-archive/privacy.html](https://buihuynhhung.github.io/teams-archive/privacy.html)

> [!IMPORTANT]
> You are responsible for following your organization's and Microsoft's policies when saving conversations.

## Limitations

- Chrome (Manifest V3, Side Panel) only.
- Images and binary files are not embedded. Search covers text, file names and links.
- Channel replies use the Graph token from your Teams session. If Graph returns 401/403, the extension falls back to Chat Service, and some replies may be missing.
- Teams internals (MSAL, Chat Service, IndexedDB) can change without notice and break capture.
- Channels saved with an early version need to be saved again for their threads to appear.

## Development

```bash
pnpm dev     # watch mode, output in .output/chrome-mv3
pnpm build   # production build
pnpm zip     # package for the Chrome Web Store
pnpm test    # unit tests (Vitest)
pnpm lint    # ESLint
pnpm format  # Prettier
```

Load `.output/chrome-mv3` as an unpacked extension. WXT does not launch Chrome on its own (`runner.disabled`).

```
src/
├── entrypoints/   background, content script, side panel, viewer
├── capture/       channel threads and Graph capture
├── content/       Teams API client and message conversion
├── archive/       IndexedDB storage, normalization, PDF export
└── search/        local search
```

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md), and report security issues privately as described in [SECURITY.md](SECURITY.md). Release notes are in [CHANGELOG.md](CHANGELOG.md).

## Credits and license

Released under the [MIT License](LICENSE).

Capture code is adapted from [teams-web-chat-exporter](https://github.com/gediz/teams-web-chat-exporter) by Nazım Gediz Aydındoğmuş (MIT). See [NOTICE](NOTICE).

Teams Archive is an independent project and is not affiliated with or endorsed by Microsoft.
