# Đưa Teams Archive lên Chrome Web Store

Bạn không thể “nộp hộ” từ máy này: Google yêu cầu **tài khoản developer của bạn**, xác minh 2 bước, và (thường) lệ phí **5 USD** một lần.

## 0. Việc đã chuẩn bị trong repo

| File | Dùng để |
|---|---|
| `.output/teams-archive-1.0.0-chrome.zip` | Upload “Package” (sau khi chạy `pnpm zip`) |
| `store/LISTING.md` | Copy tên, mô tả, giải thích quyền |
| `store/PRIVACY.md` | Chính sách quyền riêng tư (cần URL HTTPS) |
| `store/privacy.html` | Trang HTML để host GitHub Pages |
| `store/assets/` | Icon / ảnh listing nếu có |

## 1. Tài khoản

1. Bật [2-Step Verification](https://myaccount.google.com/signinoptions/two-step-verification) cho Google.
2. Vào [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
3. Đăng ký developer, trả **5 USD** nếu chưa từng trả.
4. EU: có thể hỏi **trader / identity verification** — điền thật.

## 2. Host privacy policy (bắt buộc)

Extension có `storage`, `tabs`, `downloads` và host Teams nên Google **bắt URL HTTPS** công khai, không login.

Cách nhanh:

```text
1. Tạo repo GitHub public (ví dụ teams-archive)
2. Đưa store/privacy.html lên nhánh main
3. Settings → Pages → Deploy from main
4. URL: https://buihuynhhung.github.io/teams-archive/privacy.html
5. Mở URL bằng cửa sổ ẩn danh để kiểm tra
```

Điền URL đó vào tab **Privacy** của item.

## 3. Đóng gói

Trong thư mục project:

```powershell
pnpm zip
```

File zip nằm ở `.output/` (tên có version). **Upload zip này**, không upload cả source `src/`.

Không zip thêm `node_modules`. WXT đã đóng gói đúng thư mục Chrome MV3.

## 4. Tạo item

1. Dashboard → **New item** → chọn file zip.
2. **Store listing**
   - Copy nội dung `store/LISTING.md`
   - Category: Productivity
   - Language: Vietnamese hoặc English
   - Ít nhất **1 screenshot 1280×800** (UI thật: Side Panel + trang viewer)
   - Small tile **440×280** (bắt buộc để listing hiện đẹp)
   - Icon 128 đã có trong zip
3. **Privacy**
   - Privacy policy URL
   - Tick: không thu thập / không bán data
   - Remote code: No
   - Paste justification từng quyền từ `LISTING.md`
4. **Distribution**
   - Visibility: Public (mọi người) hoặc Unlisted (chỉ ai có link — nên dùng lần đầu để tự test)
   - Countries: All hoặc chỉ VN
   - Pricing: Free
5. **Submit for review**

Review thường **vài ngày đến 2–3 tuần** vì có host permission Teams + đọc tin nhắn.

## 5. Ảnh listing

Chụp từ bản đã load unpacked (không phải mock):

1. Side Panel tab Kho, có danh sách chat/channel  
2. Trang viewer: cột trái hội thoại, khung phải thread channel  
3. Tab Sao lưu: chọn PDF / JSONL  

Kích thước: **1280×800 PNG**. Không gắn logo Chrome giả, không chữ “Best extension”.

## 6. Rủi ro review

- Tên **Teams** là thương hiệu Microsoft. Extension tương tự đã lên store, nhưng Google/Microsoft vẫn có thể hỏi. Nếu bị từ chối vì trademark, đổi tên thành kiểu “Chat Archive for Microsoft 365” và nộp lại.
- Phải ghi rõ: chỉ chạy khi user đã mở Teams web và bấm Lưu; user tự chịu trách nhiệm policy công ty.
- Không được hứa “bypass admin / export cả tenant”.

## 7. Sau khi được duyệt

Link dạng:

`https://chromewebstore.google.com/detail/teams-archive/<id>`

Cập nhật sau này: sửa code → tăng `version` trong `package.json` → `pnpm zip` → Upload new package.
