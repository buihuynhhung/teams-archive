# Teams Archive

[English](README.md) | **Tiếng Việt**

Chrome extension lưu **chat** và **channel** Microsoft Teams trên máy, rồi tìm lại sau.

Dữ liệu không gửi lên server của extension. Bạn vẫn phải tuân thủ policy công ty và Microsoft khi lưu hội thoại.

## Cài (unpacked)

1. Cần Node 22+ và pnpm.
2. Trong thư mục này:

```powershell
pnpm install
pnpm build
```

3. Chrome → `chrome://extensions` → Developer mode → Load unpacked → chọn `.output/chrome-mv3`.
4. Mở [Teams trên web](https://teams.microsoft.com) và đăng nhập.
5. Bấm icon extension. Side Panel mở bên phải.

## Dùng

1. Tab **Kho**: làm mới danh sách, chọn chat/channel, hoặc **Lưu hội thoại đang mở**.
2. **Mở trang tìm kiếm** — tab full-page kiểu Teams (cột hội thoại + khung tin, channel hiện thread/reply).
3. Lần sau bật “Chỉ lấy tin mới hơn lần lưu trước” để sync incremental.
4. Tab **Sao lưu**: xuất JSONL hoặc PDF (channel PDF gom reply vào từng thread).

## P1 (channel threads)

- Channel: lấy **post gốc + reply trong thread** (Graph `$expand=replies`, fallback Chat Service).
- Incremental: lần sau lấy thread mới/cập nhật hơn cursor (Graph sort theo lastModified của cả chain). Queue nhiều hội thoại có nghỉ 250ms để tránh 429.
- Tab Tìm kiếm: kết quả channel gom theo thread (root + reply khớp, thụt lề).

Lưu lại channel đã ingest ở P0 thì thread mới có mặt.

## Giới hạn

- Chỉ Chrome MV3 (Side Panel).
- Không nhúng ảnh/file binary; search dùng text + tên file + link.
- Graph channel replies cần token Graph của session Teams. Nếu 401/403, fallback IC3 (có thể thiếu reply).
- Teams đổi MSAL / Chat Service / IDB thì capture có thể gãy — cùng rủi ro với repo gốc.

## Phát triển

```powershell
pnpm dev
```

Load unpacked từ `.output/chrome-mv3`. `wxt` không tự mở Chrome (`runner.disabled`).

## Quyền riêng tư và giấy phép

- Chính sách quyền riêng tư: https://buihuynhhung.github.io/teams-archive/privacy.html
- MIT, xem [LICENSE](LICENSE). Code capture lấy từ [teams-web-chat-exporter](https://github.com/gediz/teams-web-chat-exporter) (MIT), xem [NOTICE](NOTICE).
