# Plan: pack storage (tải lên, lưu và sao lưu file)

- **Trạng thái:** PR 1–3 đã triển khai ngày 2026-12-28 (chờ merge). PR 4 (S3) và PR 5 (Expo, `add storage`, skill, README) hoãn theo đề xuất ở mục 7: làm khi có sản phẩm cần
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

## 8. Kết quả

### PR 1: NestJS và web React, `local-volume` (2026-12-28)

**Đã làm:** pack `storage-nestjs`, `storage-web`, `storage-web-react`; chỗ nối `storage.module.ts` và `files-panel.tsx`; `Binary()` trong auth guard; volume `files-data` ở hai file compose; runbook; 2 dòng mới trong ma trận `scaffold-e2e`.

**P0 đã kiểm:** user `node` ghi được vào volume mới; file 9 MB đi qua được cả Vite, Next.js và nginx.

**Test:**

| Phần | Kết quả |
|---|---|
| CLI (`vitest`) | 1986/1986 (100%), coverage statements 96,92%, branches 92,04%, functions 98,77%, lines 98,28% |
| Project sinh ra (`nest-react-pg`) | unit API 127/127, statements 97,05%; API e2e 19/19; trình duyệt 25 pass, 3 bỏ qua; lint, typecheck, build đạt |
| Project sinh ra (`nest-next-pg`) | lint, typecheck, unit, build đạt; trình duyệt 26 pass, 3 bỏ qua (chạy trước khi sửa theo review) |
| Bản web sau nginx | 2 MB và 9 MB trả 201, 11 MB trả 413 |
| Claude in Chrome, Playwright | đăng nhập, mục Files, file sai loại, tên dài ở 360 px |

**Lỗi đã sửa:**

- Review độc lập: nginx của React/Vue chặn thân request trên 1 MB; `files:clean` có thể xoá file không phải của nó hoặc xoá hết khi trỏ nhầm database (nay chỉ đụng tên dạng UUID, dừng khi database không biết file nào, có `--dry-run` và `--force`); ghi file có thể thiếu byte khi đĩa gần đầy; một tài khoản mở được vô hạn lượt tải cùng lúc (nay tối đa 3, tài khoản đầy bị từ chối ngay); `FILES_*` sai chỉ bị phát hiện sau migration; lỗi đọc thư mục bị nuốt.
- Playwright: tên file dài bị ép thành cột hẹp ở màn 360 px (có test trong `files.spec.ts`).

**Khác so với plan:**

- Không đặt `request_body` trong Caddy: API tự đếm và giới hạn, đặt thêm sẽ lệch khi đổi `FILES_MAX_BYTES`.
- ST-14: project không dùng storage có thêm các file chỗ nối rỗng; compose, `.env.example`, Dockerfile, nginx và runbook không đổi.

**Vận hành:** thêm tuỳ chọn `FILES_MAX_BYTES`, `FILES_QUOTA_BYTES` trong `.env`; có migration `20260103000000_files`; **file chưa được backup** (PR 3).

**Chưa test:** `docker compose up` đầy đủ với volume `files-data`, deploy VPS thật, đứt kết nối giữa chừng và đĩa đầy thật.

### PR 2a: Vue và Nuxt (2026-12-28)

PR 2 tách đôi: phần web Vue/Nuxt làm trước; FastAPI, Spring, Gin làm ở PR 2b.

**Đã làm:** pack `storage-web-vue`, chỗ nối `files/FilesPanel.vue`, 2 dòng ma trận `scaffold-e2e`. Test trình duyệt đợi input được bật (trang Nuxt hiện trước khi chạy được).

**Test:** CLI 1989/1989; project sinh ra `nest-vue-pg` và `nest-nuxt-pg`: lint, typecheck, unit, build đạt; trình duyệt 26 và 27 pass, 3 bỏ qua.

**Chưa test:** không chạy riêng vòng Claude in Chrome và Playwright MCP cho giao diện Vue; chỉ có test trình duyệt tự động (gồm màn 360 px).

### PR 2b: FastAPI (2026-12-28)

PR 2b tách tiếp: FastAPI làm trước, Gin và Spring theo sau.

**Đã làm:** pack `storage-fastapi`, chỗ nối `storage_setup.py`, dòng ma trận `fastapi-next-storage`.

**Test:** CLI 1995/1995; project sinh ra: ruff, mypy, unit 126 pass (2 bỏ qua), API e2e 11/11, web lint/typecheck/unit/build đạt, trình duyệt 27 pass (3 bỏ qua). Máy chỉ có Python 3.14 nên chạy thử bằng 3.14; 3.13 do CI kiểm.

**Lỗi review độc lập tìm ra, đã sửa:** giữ kết nối database suốt lúc truyền file (cạn pool); `add mobile expo` làm project FastAPI cũ thiếu `storage_setup.py`; có thể còn dòng mà mất file khi `refresh` lỗi; runbook ghi lệnh dọn của Node cho project Python; sau 413 server vẫn đọc tiếp.

### PR 2c: Gin (2026-12-28)

**Đã làm:** pack `storage-gin`, chỗ nối `internal/app/files.go`, lệnh `api clean-files`, dòng ma trận `gin-next-storage`.

**Test:** CLI đạt 100%; project sinh ra: lint, vet, unit (coverage 83,6%), e2e với PostgreSQL, build đạt; trình duyệt 27 pass, 3 bỏ qua (3 lần liền).

**Lỗi đã sửa sau review độc lập:** COMMIT bị cắt giữa chừng có thể mất file trong khi còn dòng; e2e chưa kiểm quyền giữa hai tài khoản trên database thật; trình duyệt có thể cache file sau khi đăng xuất (thêm `Cache-Control: private, no-store`, cả FastAPI); giới hạn quá lớn làm tràn số; `FILES_*` sai chỉ bị phát hiện sau migration; `clean-files` dừng khi file vừa được chuyển đi.

**Còn lại:** Gin chưa đặt hạn đọc body, ba lượt tải bị treo làm tài khoản đó nhận 429 cho tới khi kết nối đóng.

### PR 2c: Spring Boot (2026-12-28)

**Đã làm:** pack `storage-spring` (đủ 4 backend), interface `SignedInAccount` để gói `files` lấy được tài khoản đăng nhập, migration `V3__files.sql`, profile `clean-files`, dòng ma trận `spring-next-storage`.

**Test:** CLI 2000/2000 (100%). Project sinh ra: lint, 115 unit (dòng 92,3%, nhánh 89,6%), 12 integration trên PostgreSQL, build, web lint/typecheck/test/build đạt; trình duyệt 27 pass, 3 bỏ qua. Chạy jar thật: tải 9 MB được 201 và tải về giống hệt, 11 MB và 30 MB được 413, thiếu Content-Type được 415.

**Chú ý:** chạy trên JDK 25 (ở máy này dùng image `eclipse-temurin:25-jdk` vì host chỉ có Java 17). `files:clean` chạy tay với `--dry-run`/`--force` thì dùng `java -jar app.jar --spring.profiles.active=clean-files`.

**Lỗi đã sửa sau review độc lập:** COMMIT không rõ kết quả thì nội dung file bị xoá; Tomcat cắt kết nối khi từ chối file lớn chưa đọc (đặt `maxSwallowSize` bằng hai lần giới hạn); `FILES_*` sai chỉ bị phát hiện sau migration; `Content-Type` hỏng trả 500; suất tải lên có thể không được trả; `clean-files` dừng khi file vừa được chuyển đi; thiếu test quyền giữa hai tài khoản trên database thật và test giới hạn ba lượt cùng lúc.

### PR 3: sao lưu và khôi phục file trên VPS (2026-12-28)

**Đã làm:** pack `storage-vps` (`backup-files.sh`, `restore-files.sh`), `backup.sh daily` gọi sau khi dump, runbook en/vi, `deploy-e2e` thêm ST-09/ST-10 cho `nest-next-pg` và `gin-next-pg`.

**Khác thiết kế:** danh sách file lấy từ database, không quét volume; `.deploy/files-copied` ghi file đã chép. Không có `BACKUP_REMOTE` thì file không được sao lưu (không chép thêm một bản trên cùng ổ đĩa).

**Test:** CLI 2010/2010 (100%), shellcheck và actionlint đạt. `deploy-e2e` không chạy ở máy này (nó xoá volume trong VPS giả), chỉ chạy trên CI.

**Vận hành:** đặt `BACKUP_REMOTE` và `BACKUP_AGE_RECIPIENT` trong `.env` của server; file đã xoá trong app vẫn còn ở bản sao.

**Lỗi đã sửa sau review độc lập:** runbook khuyên đặt retention ở đích sẽ làm hết hạn file chỉ được chép một lần; database ngừng trả lời bị coi như "file đã xoá"; `restore-files.sh` bỏ qua file chưa giải mã; `deploy-e2e` chưa thật sự kiểm ST-09.
