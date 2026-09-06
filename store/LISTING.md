# Chrome Web Store listing copy

Paste these into [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).

## Name (max 45)

```
Teams Archive
```

## Summary (max 132)

Vietnamese:

```
Lưu chat và channel Microsoft Teams trên máy để tìm lại. Không gửi dữ liệu lên server của nhà phát triển.
```

English:

```
Save Microsoft Teams web chats and channels on your device to search later. Nothing is sent to the developer.
```

## Category

Productivity (or Workflow & Planning)

## Language

Vietnamese (or English if you publish EN listing)

## Description

```
Teams Archive is a Chrome extension that saves Microsoft Teams web chats and team channels onto your own computer so you can search them later.

How to use
1. Open Microsoft Teams in Chrome and sign in.
2. Click the Teams Archive icon to open the side panel.
3. Refresh the conversation list, select chats or channels, and save them.
4. Open the search page (Teams-like viewer) to browse threads and find old messages.
5. Export JSONL or PDF backups from the Backup tab.

What is saved
• 1:1 chats, group chats, meeting chats, and team channels
• Channel posts with replies grouped into threads
• Authors, timestamps, subjects, mentions, and attachment names/links
• Incremental sync: later saves can fetch only newer messages

Privacy
The extension runs as you, in your browser, using the Teams session you already have. Saved data stays in this Chrome profile. Exports are downloaded locally. No analytics and no developer backend.

You are responsible for following your organization's and Microsoft's policies when saving conversations.

Open source capture logic is adapted from teams-web-chat-exporter (MIT).
```

Vietnamese description (optional extra locale):

```
Teams Archive là tiện ích Chrome lưu chat và channel Microsoft Teams trên máy của bạn để tìm lại sau.

Cách dùng
1. Mở Microsoft Teams trên Chrome và đăng nhập.
2. Bấm icon Teams Archive để mở Side Panel.
3. Làm mới danh sách, chọn chat/channel, rồi lưu vào kho local.
4. Mở trang tìm kiếm (giao diện giống Teams) để xem thread và tìm tin cũ.
5. Tab Sao lưu: xuất JSONL hoặc PDF.

Dữ liệu lưu trên máy này, không gửi lên server của nhà phát triển. Bạn tự tuân thủ quy định công ty và Microsoft khi lưu hội thoại.
```

## Official URL

Leave empty, or your GitHub repo once public.

## Support email

Your email (shown to users).

---

## Privacy practices (dashboard checkboxes)

- Collects user data: **No** (developer does not collect).  
  If the form asks whether the *extension* handles user data locally: disclose **Yes, stored locally only** if that option exists.
- Sold to third parties: **No**
- Used for credit-worthiness: **No**
- Transferred in a way that is unexpected: **No**
- Remote code: **No** (all code is in the package)

Data types (if forced to tick something): Personally identifiable info / user content — **stored on device, not sent to developer**.

Privacy policy URL: host `store/PRIVACY.md` on HTTPS (GitHub Pages, or a public repo file via GitHub Pages). Example after you push:

`https://<user>.github.io/teams-archive/privacy.html`

---

## Permission justifications (paste per field)

**storage**  
Saves the user’s archive and settings in chrome.storage / IndexedDB on this device only.

**scripting**  
Injects a content script into an already-open Teams tab so a save can run without requiring a full page reload.

**sidePanel**  
Shows the save and backup UI beside the Teams web app.

**downloads**  
Writes JSONL and PDF files the user explicitly exports.

**tabs**  
Finds the signed-in Microsoft Teams web tab so the extension can list conversations and start a save.

**Host permissions (Teams, Graph, Skype AMS, SharePoint)**  
Reads chat/channel messages and attachment metadata from Microsoft endpoints using the user’s existing session. No other sites.

---

## Single purpose

Save Microsoft Teams web conversations locally for personal search and backup.

---

## Review notes (optional “notes for reviewers”)

```
Source is local-only. No remote code, no analytics, no developer server.

The content script runs only on Microsoft Teams web hosts. It uses the signed-in user's Chat Service / Graph session to fetch conversations the user can already see in Teams, then stores messages in extension IndexedDB.

Users must have Teams open in Chrome. PDF generation uses bundled Noto Sans and pdf-lib; no network.

Please test: open https://teams.microsoft.com or https://teams.cloud.microsoft, click the action icon, save one chat, open the viewer from the side panel.
```
