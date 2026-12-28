# Plan: pack storage (tải lên, lưu và sao lưu file)

- **Trạng thái:** Đã duyệt ngày 2026-12-28, đang triển khai (câu hỏi mở chọn theo phương án đề xuất)
- **Ngày tạo:** 2026-12-28
- **Nguồn:** mục 3 của [`remaining-work.md`](remaining-work.md); mục 8 của plan 6j (`git show cbfa26e:docs/plan-phase-6j-file-storage.md`)
- **Cỡ task:** L, 5 PR, mỗi PR có review độc lập

## 1. Mục tiêu

Dự án chọn `data.storage` có sẵn chức năng tải file lên, xem danh sách, tải về, xoá; file riêng tư theo tài khoản và được sao lưu.

**Ngoài phạm vi:** ảnh thu nhỏ, quét virus, CDN, file công khai, tải lên nhiều phần, GCS.

## 2. Hiện trạng

- `data.storage` đã hỏi được lúc `init`, nhưng `scaffold` chỉ báo "đã khai báo nhưng không được sinh".
- Service `api` trên VPS không có volume: ghi file vào container thì mất ở lần deploy sau.
- Container chạy bằng user thường, nên volume phải có quyền ghi cho user đó.
- `backup.sh` chỉ dump database.
- Chốt đăng nhập của API **từ chối mọi request ghi không phải JSON** (chống giả mạo request). Form `multipart` sẽ bị 415.
- Trên AWS, API, web và migrate dùng **chung một task role**. Gắn quyền S3 vào đó thì web cũng đọc được file.

## 3. Thiết kế

### 3.1 Phạm vi hỗ trợ

| `data.storage` | Đích | Cách lưu |
|---|---|---|
| `local-volume` | `vps-compose` | Volume `files-data` |
| `s3` | `aws-ecs`, `vps-compose` | S3 |
| `r2`, `seaweedfs` | `vps-compose` | API S3 với endpoint riêng |

**Bắt buộc có `auth: self-jwt`**, vì mỗi file có chủ. Không có thì vẫn báo "không được sinh" như hiện nay.

### 3.2 API (giống nhau ở 4 backend)

| Lệnh | Kết quả |
|---|---|
| `POST /api/files?name=...` | Thân request là nội dung file, `Content-Type: application/octet-stream`; trả 201 |
| `GET /api/files?limit&cursor` | File của tài khoản, phân trang như `items` |
| `GET /api/files/:id/content` | Tải về |
| `DELETE /api/files/:id` | 204 |

- **Gửi byte thô thay cho `multipart`:** trình duyệt phải hỏi trước (preflight) với kiểu này nên vẫn chống được form giả mạo. Bốn backend không cần thư viện tách form, và ghi thẳng ra đĩa không giữ cả file trong RAM. Chốt đăng nhập chỉ mở kiểu này cho đúng route tải lên.
- **File của người khác:** trả 404, không phải 403, để không lộ file có tồn tại.
- **Mọi lượt đi qua API**, kể cả S3. Một hợp đồng cho mọi nơi lưu, và SeaweedFS không phải mở cổng. Link S3 có hạn để sau, khi file lớn cần tới.

### 3.3 An toàn

- Khoá lưu là UUID do server sinh; tên gốc chỉ nằm trong database.
- Giới hạn cỡ `FILES_MAX_BYTES`, mặc định 10 MB, đếm khi đọc chứ không tin `Content-Length`. Caddy chặn thêm ở ngoài.
- Danh sách loại cho phép, kiểm bằng byte đầu file: PNG, JPEG, WebP, PDF. Không có SVG và HTML.
- Tải về luôn là `attachment` và `nosniff`. Tên file được mã hoá đúng chuẩn trong header.
- Hạn mức mỗi tài khoản `FILES_QUOTA_BYTES`, mặc định 500 MB, để một người không làm đầy đĩa chung với database.

### 3.4 Dữ liệu

Bảng `files`: `id`, `owner_id`, `key`, `name`, `type`, `size`, `created_at`. Ghi file trước rồi thêm bản ghi; xoá bản ghi trước rồi xoá file. Đứt giữa chừng chỉ để lại file thừa, không có bản ghi trỏ vào file không tồn tại. Lệnh `files:clean` xoá file thừa cũ hơn 7 ngày.

### 3.5 Hạ tầng

- **VPS:** volume `files-data`; Dockerfile tạo sẵn `/data/files` thuộc user của app để volume mới có đúng quyền.
- **Sao lưu VPS:** dump database trước, chép file sau. File không bao giờ đổi nội dung, nên mỗi file chỉ mã hoá bằng `age` và chép **một lần**. Không xoá bản sao theo nguồn. Có `restore-files.sh` và mục trong runbook.
- **AWS:** bucket riêng tư, mã hoá, bật versioning và giữ bản cũ 30 ngày. **Tách task role của API**, chỉ có quyền đọc, ghi, xoá object trong bucket đó.

### 3.6 Giao diện

Web: ô chọn file, tiến trình, danh sách, tải về, xoá có hỏi lại. Mobile: `expo-document-picker`. Chữ đi qua `src/i18n` (en, vi).

## 4. Các phần

| PR | Nội dung |
|---|---|
| 1 | Điểm nối, schema, `local-volume` cho NestJS và web React; chạy thật trọn luồng |
| 2 | FastAPI, Spring, Gin; Vue, Nuxt; test hợp đồng chung |
| 3 | Volume, sao lưu, khôi phục trên VPS; mở rộng `deploy-e2e` |
| 4 | S3 cho 4 backend, Terraform; thử bằng SeaweedFS trong CI |
| 5 | Expo, `add storage`, skill, README |

**P0 trước PR 1:** kiểm quyền ghi của volume mới với user thường trên 4 image; proxy dev của Next.js và Nuxt có truyền thân 10 MB nguyên vẹn không.

## 5. Case

| ID | Case | Lớp |
|---|---|---|
| ST-01 | Tải lên, liệt kê, tải về giống từng byte, xoá | E2E, 4 backend |
| ST-02 | Chưa đăng nhập: 401. File của người khác: 404 khi đọc và xoá | E2E |
| ST-03 | Vượt cỡ, kể cả khi `Content-Length` khai sai: 413, không còn file dở | E2E |
| ST-04 | HTML đổi đuôi `.png`, file rỗng: từ chối | Unit, E2E |
| ST-05 | Tên có `../`, xuống dòng, tiếng Việt, rất dài | Unit, E2E |
| ST-06 | Vượt hạn mức, kể cả hai lượt gửi đồng thời | E2E |
| ST-07 | Request JSON-only cũ vẫn bị chặn 415 ở mọi route khác | E2E |
| ST-08 | Đứt kết nối, đầy đĩa, S3 lỗi: báo lỗi đúng, không có bản ghi mồ côi | Integration |
| ST-09 | Deploy bản mới và rollback: file còn nguyên | `deploy-e2e` |
| ST-10 | Sao lưu, xoá volume **của CI**, khôi phục: file đọc được | `deploy-e2e` |
| ST-11 | Sao lưu lần hai chỉ chép file mới; đích sao lưu lỗi thì báo fail | Integration |
| ST-12 | Terraform: bucket không công khai, role của web không có quyền S3 | `terraform test` |
| ST-13 | `files:clean` không xoá file đang được tải lên | Integration |
| ST-14 | `storage: none`: mọi snapshot không đổi | Snapshot |
| ST-15 | `add storage` trên dự án có sẵn, có auth và không có auth | Unit, `scaffold-e2e` |

## 6. Rủi ro

- **Đầy đĩa làm hỏng cả database** khi dùng chung một ổ: hạn mức mỗi tài khoản, và runbook có mục theo dõi đĩa.
- **AWS:** đổi task role làm `terraform plan` của dự án có sẵn có thay đổi; chỉ áp dụng khi bật storage.
- **CI dài hơn:** chỉ thêm storage vào vài dòng của ma trận, không nhân đôi.
- **Chưa kiểm được:** S3 thật và R2 cần tài khoản.

## 7. Cần bạn quyết

1. Có sản phẩm nào sắp cần tải file không? Đề xuất: **chưa có thì chỉ làm PR 1–3**, S3 và mobile khi cần.
2. Giới hạn mặc định 10 MB mỗi file, 500 MB mỗi tài khoản, bốn loại file ở 3.3 đã hợp lý chưa?
3. File đã xoá trong app vẫn còn ở bản sao lưu. Đề xuất: **giữ**, và ghi trong runbook cách xoá hẳn khi có yêu cầu về dữ liệu cá nhân.
