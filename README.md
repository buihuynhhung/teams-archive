# Teams Archive

**English** | [Tiếng Việt](README.vi.md)

A Chrome extension that saves Microsoft Teams **chats** and **channels** on your own computer so you can search them later.

No data is sent to any server run by the extension. You are still responsible for following your company's and Microsoft's policies when saving conversations.

## Install (unpacked)

1. You need Node 22+ and pnpm.
2. In this folder:

```powershell
pnpm install
pnpm build
```

3. In Chrome, open `chrome://extensions`, turn on Developer mode, click Load unpacked, and pick `.output/chrome-mv3`.
4. Open [Teams on the web](https://teams.microsoft.com) and sign in.
5. Click the extension icon. The Side Panel opens on the right.

## Usage

1. **Kho** (Archive) tab: refresh the list, select chats/channels, or click **Lưu hội thoại đang mở** (Save the open conversation).
2. **Mở trang tìm kiếm** (Open search page) opens a full-page, Teams-like viewer (conversation list plus message pane; channels show threads and replies).
3. Next time, turn on "Chỉ lấy tin mới hơn lần lưu trước" (Only fetch messages newer than the last save) for incremental sync.
4. **Sao lưu** (Backup) tab: export JSONL or PDF (channel PDFs group replies under each thread).

The UI is currently in Vietnamese; English labels above are translations.

## P1 (channel threads)

- Channels: saves the **root post plus thread replies** (Graph `$expand=replies`, falling back to Chat Service).
- Incremental: later saves fetch threads that are new or updated since the cursor (Graph sorts by the lastModified time of the whole chain). Queued conversations pause 250 ms between requests to avoid 429s.
- Search tab: channel results are grouped by thread (root plus matching replies, indented).

Channels saved under P0 need to be saved again for threads to appear.

## Limitations

- Chrome MV3 only (Side Panel).
- Images and binary files are not embedded; search covers text, file names and links.
- Graph channel replies need the Graph token from the Teams session. On 401/403 it falls back to IC3 (some replies may be missing).
- If Teams changes MSAL, Chat Service or IndexedDB, capture may break. The upstream project carries the same risk.

## Development

```powershell
pnpm dev
```

Load unpacked from `.output/chrome-mv3`. `wxt` does not launch Chrome on its own (`runner.disabled`).

## Privacy and license

- Privacy policy: https://buihuynhhung.github.io/teams-archive/privacy.html
- MIT, see [LICENSE](LICENSE). Capture code is adapted from [teams-web-chat-exporter](https://github.com/gediz/teams-web-chat-exporter) (MIT), see [NOTICE](NOTICE).
