# Privacy Policy — Teams Archive

**Effective date:** 6 April 2026  
**Product:** Teams Archive Chrome extension

Teams Archive is a browser extension that saves Microsoft Teams web conversations on **your own computer** so you can search them later.

## Data we collect

The extension developer **does not collect, transmit, or sell** your data.

The extension may read, on your device only:

- Microsoft Teams chat and channel messages you choose to save (text, authors, timestamps, subjects, mentions, attachment names and links)
- Your existing Teams web session (tokens already stored by Teams in the browser) in order to fetch those messages
- Export preferences and the local archive (IndexedDB / `chrome.storage`) on this device

## How data is used

Saved messages are used only to:

- Display them in the on-device viewer
- Search them on this device
- Export JSONL or PDF files you download to this device

## How data is stored and shared

- Archive data stays in Chrome profile storage on your machine.
- Files you export (JSONL, PDF) are saved through the browser download dialog to a folder you choose.
- **No data is sent to the extension developer, analytics services, or any third-party server.**
- Network requests go only to Microsoft Teams, Microsoft Graph, Skype AMS, and SharePoint/OneDrive hosts you are already signed in to.

## Who can see your data

Only you (and anyone with access to this Chrome profile or the files you export). Your organization and Microsoft may still apply their own policies to Teams content.

## Your choices

- Do not click Save if you do not want a conversation stored locally.
- Use **Sao lưu → Xóa toàn bộ kho local** to delete the on-device archive.
- Uninstall the extension to remove its storage from this profile (Chrome may keep it until you clear extension data).

## Permissions (why they exist)

| Permission | Why |
|---|---|
| `storage` | Keep export settings and the local archive index on this device |
| `scripting` | Inject the reader into an already-open Teams tab |
| `sidePanel` | Show the save/backup panel next to Teams |
| `downloads` | Save JSONL/PDF backups you request |
| `tabs` | Find the open Teams web tab |
| Host access to `teams.microsoft.com`, `cloud.microsoft`, `teams.live.com`, Graph, Skype AMS, SharePoint | Read messages and related files using **your** signed-in session |

## Contact

For privacy questions about this extension, open an issue on the project repository or email the publisher address you list on the Chrome Web Store listing.

You are responsible for following your organization’s and Microsoft’s policies when saving conversations.
