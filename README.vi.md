<div align="center">

<img src="store/assets/icon-128.png" alt="Teams Archive" width="96" height="96" />

# Teams Archive

**Giữ lại hội thoại Microsoft Teams. Tìm lại bất cứ lúc nào, ngay trên máy của bạn.**

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/ohommobhipidoobgjdegehjjjeacpogi?label=Chrome%20Web%20Store&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/teams-archive/ohommobhipidoobgjdegehjjjeacpogi)
[![CI](https://github.com/buihuynhhung/teams-archive/actions/workflows/ci.yml/badge.svg)](https://github.com/buihuynhhung/teams-archive/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-4285F4?logo=googlechrome&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Built with WXT](https://img.shields.io/badge/built%20with-WXT-67D55E)
[![Tested with Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)](tests/)
[![Code style: Prettier](https://img.shields.io/badge/code%20style-Prettier-F7B93E?logo=prettier&logoColor=black)](https://prettier.io)

[English](README.md) · **Tiếng Việt**

<a href="https://chromewebstore.google.com/detail/teams-archive/ohommobhipidoobgjdegehjjjeacpogi"><b>⬇️ Cài từ Chrome Web Store</b></a>

</div>

---

Teams Archive là tiện ích Chrome lưu chat và channel Microsoft Teams (bản web) vào kho local ngay trong trình duyệt. Bạn xem lại bằng giao diện giống Teams, tìm trong toàn bộ kho, và xuất backup ra JSONL hoặc PDF. Dữ liệu không rời khỏi máy.

<p align="center">
  <img src="store/assets/screenshot-viewer-1280x800.png" alt="Trang tìm kiếm với danh sách hội thoại và tin nhắn theo thread" width="760" />
</p>

## Điểm nổi bật

- 🔒 **Riêng tư.** Dữ liệu nằm trong Chrome profile của bạn. Không backend, không analytics, không tải code từ xa.
- 💬 **Chat và channel.** Chat 1:1, chat nhóm, chat cuộc họp và channel của team, kèm người gửi, thời gian, tiêu đề, mention và link file đính kèm.
- 🧵 **Thread đầy đủ.** Post trong channel được lưu cùng reply và hiển thị theo thread.
- ⚡ **Sync incremental.** Lần lưu sau chỉ lấy tin mới, lưu hàng loạt có nghỉ giữa các request để tránh bị giới hạn.
- 🔎 **Tìm kiếm local.** Tìm theo nội dung, người gửi, tiêu đề và tên file. Kết quả channel gom theo thread.
- 📦 **Backup của bạn.** Xuất một hội thoại hoặc cả kho ra JSONL, hoặc PDF dễ đọc.

## Cách hoạt động

Extension chạy dưới danh nghĩa của bạn, trong tab Teams bạn đã đăng nhập. Nó chỉ đọc những hội thoại bạn vốn xem được, qua Chat Service và Graph của Microsoft, rồi lưu vào IndexedDB của extension trên máy này.

```
Tab Teams web ──(session của bạn)──▶ Teams Archive ──▶ IndexedDB (Chrome profile này)
                                           │
                                           ├──▶ Trang tìm kiếm
                                           └──▶ Xuất JSONL / PDF (tải về máy)
```

## Bắt đầu

### Từ Chrome Web Store (khuyên dùng)

1. Cài [Teams Archive](https://chromewebstore.google.com/detail/teams-archive/ohommobhipidoobgjdegehjjjeacpogi).
2. Mở [Teams trên web](https://teams.microsoft.com) và đăng nhập.
3. Bấm icon Teams Archive. Side Panel mở cạnh Teams.

### Từ file zip trong Release

Tải file zip mới nhất ở [Releases](https://github.com/buihuynhhung/teams-archive/releases), giải nén, rồi **Load unpacked** thư mục đó trong `chrome://extensions` (bật Developer mode).

### Từ source

**Yêu cầu:** Chrome 116+, Node.js 22+, [pnpm](https://pnpm.io).

```bash
git clone https://github.com/buihuynhhung/teams-archive.git
cd teams-archive
pnpm install
pnpm build
```

1. Mở `chrome://extensions`, bật **Developer mode**.
2. Bấm **Load unpacked**, chọn thư mục `.output/chrome-mv3`.
3. Mở [Teams trên web](https://teams.microsoft.com) và đăng nhập.
4. Bấm icon Teams Archive. Side Panel mở cạnh Teams.

## Sử dụng

<img src="store/assets/screenshot-sidepanel-1280x800.png" alt="Side Panel với danh sách hội thoại" width="420" align="right" />

1. Tab **Kho**: bấm **Làm mới danh sách Teams**, tích các chat/channel cần lưu, rồi **Lưu các mục đã chọn**. Hoặc bấm **Lưu hội thoại đang mở**.
2. Giữ bật **Chỉ lấy tin mới hơn lần lưu trước** để sync incremental.
3. Bấm **Mở trang tìm kiếm** để xem và tìm trong kho ở trang full-page.
4. Tab **Sao lưu**: xuất JSONL hoặc PDF, cho một hội thoại hoặc cả kho.

<br clear="right" />

## Quyền riêng tư

- Không gửi dữ liệu cho nhà phát triển hay bên thứ ba.
- File xuất là file thường, tải về máy bạn.
- Có thể xóa toàn bộ kho local ở tab Sao lưu bất cứ lúc nào.

Chính sách đầy đủ: [buihuynhhung.github.io/teams-archive/privacy.html](https://buihuynhhung.github.io/teams-archive/privacy.html)

> [!IMPORTANT]
> Bạn tự chịu trách nhiệm tuân thủ quy định của công ty và Microsoft khi lưu hội thoại.

## Giới hạn

- Chỉ Chrome (Manifest V3, Side Panel).
- Không nhúng ảnh/file binary. Tìm kiếm dùng text, tên file và link.
- Reply trong channel dùng token Graph của session Teams. Nếu Graph trả 401/403, extension chuyển sang Chat Service và có thể thiếu reply.
- Teams có thể đổi MSAL, Chat Service hay IndexedDB bất cứ lúc nào, làm capture bị gãy.
- Channel lưu bằng bản đầu tiên cần lưu lại để có thread.

## Phát triển

```bash
pnpm dev     # watch mode, output ở .output/chrome-mv3
pnpm build   # build production
pnpm zip     # đóng gói cho Chrome Web Store
pnpm test    # unit test (Vitest)
pnpm lint    # ESLint
pnpm format  # Prettier
```

Load `.output/chrome-mv3` dạng unpacked. WXT không tự mở Chrome (`runner.disabled`).

```
src/
├── entrypoints/   background, content script, side panel, viewer
├── capture/       capture thread channel và Graph
├── content/       Teams API client và chuyển đổi tin nhắn
├── archive/       lưu IndexedDB, chuẩn hóa, xuất PDF
└── search/        tìm kiếm local
```

## Đóng góp

Mọi báo lỗi và pull request đều được hoan nghênh. Xem [CONTRIBUTING.md](CONTRIBUTING.md) (tiếng Anh), và báo lỗ hổng bảo mật một cách riêng tư theo [SECURITY.md](SECURITY.md). Lịch sử thay đổi ở [CHANGELOG.md](CHANGELOG.md).

## Ghi công và giấy phép

Phát hành theo [MIT License](LICENSE).

Code capture lấy từ [teams-web-chat-exporter](https://github.com/gediz/teams-web-chat-exporter) của Nazım Gediz Aydındoğmuş (MIT). Xem [NOTICE](NOTICE).

Teams Archive là dự án độc lập, không liên kết hay được Microsoft bảo trợ.
