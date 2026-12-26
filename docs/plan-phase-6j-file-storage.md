# Plan: Giai đoạn 6j — Khảo sát và quyết định nơi lưu file

- **Trạng thái:** Đã triển khai 2026-12-26 (branch `feat/file-storage`), chưa phát hành; 7 eval case đã đạt
- **Ngày tạo:** 2026-12-15
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (giai đoạn 6)
- **Liên quan:** [`plan-phase-6g-web-ui.md`](plan-phase-6g-web-ui.md), [`plan-phase-6h-backend-foundation.md`](plan-phase-6h-backend-foundation.md) (cố ý để upload ngoài phạm vi), [`plan-phase-6-auth.md`](plan-phase-6-auth.md) (pack storage cần auth trước)
- **Cỡ task:** **M** (CLI và 3 skill, không sinh code ứng dụng), 1 PR, có review độc lập

## 1. Mục tiêu

Dự án có ảnh, PDF, văn bản do người dùng tải lên được hỏi đúng câu từ đầu. Nơi lưu được chọn theo nhu cầu, có lý do ghi lại, và file được sao lưu.

**Xong khi:**

1. PRD của sản phẩm có file ghi rõ: loại file, cỡ lớn nhất, ai được xem, dung lượng dự kiến, giữ bao lâu.
2. Sản phẩm không có file thì không bị hỏi thêm câu nào.
3. PRD có file mà manifest ghi `storage: none` thì `architecture` nêu ra và hỏi, không im lặng bỏ qua.
4. Chọn được "đĩa của server" và một kho S3 tự host còn được bảo trì.
5. `docs/infra.md` của dự án tự lưu file luôn có phần sao lưu và khôi phục file.

**Ngoài phạm vi:** sinh code upload, bucket, volume, script sao lưu file (pack storage, mục 8); file tĩnh đóng gói cùng web (`public/`, ảnh giao diện), vì chúng nằm trong image và không cần quyết định gì.

## 2. Hiện trạng (đọc code 2026-12-15)

| Chỗ | Hiện tại | Thiếu |
|---|---|---|
| `init` (`cli/src/catalog/catalog.ts:379`) | Có câu "Lưu file": S3, R2, MinIO, GCS, `auto`, `none`, `other`; mặc định `none` | Không có đĩa server. MinIO không còn được bảo trì |
| `scaffold` (`cli/src/scaffold/plan.ts:107`) | Chỉ báo "đã khai báo nhưng không được sinh" | Không có pack |
| `discovery` | Ngân hàng câu hỏi có "What is stored?" chung chung | Không hỏi về file |
| `architecture` | Xử lý trường `auto` và lựa chọn mà PRD làm cho đáng ngờ | Không nhắc tới file, không có tiêu chí chọn |
| `infra`, agent `infra-reviewer` | Phần sao lưu chỉ nghĩ tới database | Không hỏi về file |
| `scripts/backup.sh` (VPS) | Chỉ `pg_dump` | Không sao lưu file |
| `docker-compose.prod.yml` (VPS) | Service `api` không có volume | Ghi file vào container thì **mất ở lần deploy sau** |

- **Thứ tự hỏi:** `init` chạy trước khi có PRD, nên `none` thường là giá trị mặc định chứ chưa phải một quyết định.
- **Container chạy bằng user thường** (`node` hoặc `app`), nên volume mới phải được cấp quyền ghi.

### Tình trạng các kho tự host (tra trên GitHub và trang dự án 2026-12-15)

| Kho | Giấy phép | Tình trạng |
|---|---|---|
| MinIO | AGPL-3.0 | Repo **đã archive**, README ghi không còn bảo trì; bản cuối 2025-10-15 |
| SeaweedFS | Apache-2.0 | Đang phát triển, bản `4.58` ngày 2026-12-14 |
| RustFS | Apache-2.0 | Đang phát triển, bản `1.0.7` ngày 2026-11-26; còn mới |
| Garage | AGPL-3.0 | Đang phát triển, bản ổn định `v2.6.0` ngày 2026-11-24 |

Chưa chạy thử kho nào. Bước P0 phải thử SeaweedFS trước khi đưa vào danh sách.

## 3. Quyết định thiết kế

### 3.1 Hỏi ở `discovery`, quyết ở `architecture`

Thêm một dòng "Files" vào `discovery/references/questions.md`, chỉ dùng khi sản phẩm có file. Vẫn giữ giới hạn 4 câu mỗi vòng, nên gộp thành tối đa 2 câu:

1. Người dùng tải lên hoặc hệ thống sinh ra loại file nào, lớn nhất cỡ bao nhiêu, năm đầu khoảng bao nhiêu?
2. Ai được xem: công khai, người đăng nhập, hay chỉ chủ file? Có phải giữ hoặc xoá theo thời hạn không?

Câu trả lời ghi vào "Yêu cầu phi chức năng" của PRD. `discovery` không nhắc tên công nghệ. Template PRD không đổi.

### 3.2 Danh sách `data.storage`

| Id | Nhãn | Thay đổi |
|---|---|---|
| `local-volume` | Đĩa của server (volume) | **Thêm** |
| `seaweedfs` | SeaweedFS (tự host, API S3) | **Thêm**, nếu P0 đạt |
| `s3`, `r2`, `gcs` | Giữ nguyên | — |
| `minio` | MinIO | **Ẩn khỏi câu hỏi**; manifest cũ và `adopt` vẫn nhận |

- Garage và RustFS đi qua `other` cùng `notes`, để danh sách ngắn.
- Không thêm "lưu trong database". Nó chỉ hợp với vài file rất nhỏ; khi đó giữ `none` và ghi lý do trong ADR.
- Mặc định của `init` vẫn là `none`.
- Ẩn `minio` cần một cờ mới trên `Option` (ví dụ `retired: true`). Schema vẫn lấy từ `IDS`, nên manifest cũ không hỏng.

### 3.3 Tiêu chí chọn

Viết vào file mới `architecture/references/storage.md`, chỉ đọc khi PRD có file:

| Chọn | Khi | Cái giá |
|---|---|---|
| `local-volume` | `vps-compose`, một server, dung lượng vừa với đĩa | Phải tự sao lưu; không chạy được nhiều server |
| `s3`, `r2`, `gcs` | Chạy trên cloud, nhiều bản API, nhiều file, cần CDN | Trả tiền theo dung lượng và lượt gọi; R2 và S3 tính phí tải ra khác nhau, tra giá lúc quyết định |
| `seaweedfs` | Bắt buộc giữ dữ liệu trên máy mình **và** cần API S3 | Thêm một dịch vụ phải vận hành và sao lưu |

**Khuyến nghị mặc định:** trên `vps-compose` là `local-volume` khi file ít, dịch vụ S3 trên cloud khi file nhiều. Trên `aws-ecs` là `s3`.

**Kho tự host trên cùng VPS không an toàn hơn đĩa server:** hỏng máy thì mất cả hai. Skill phải nói rõ điều này.

### 3.4 Chặn kết hợp sai

`local-volume` chỉ hợp với đích có đĩa bền: `vps-compose`, `coolify`, `dokploy`. Với `aws-ecs` (Fargate), `vercel`, `cloudflare` và các đích tương tự, file mất khi container hoặc function được thay.

- `init` hỏi đích deploy (`catalog.ts:259`) trước nơi lưu file (`catalog.ts:379`), nên dùng `requires` có sẵn của `Option`: chỉ hiện `local-volume` với ba đích trên, hoặc khi đích là `auto`, `other`.
- Manifest còn được sửa tay hoặc do `architecture` ghi, nên `doctor` cũng **cảnh báo** khi gặp kết hợp này. Không báo lỗi, vì người dùng có thể tự gắn ổ mạng. `architecture` phải nêu trước khi chốt.

### 3.5 Quy tắc chung cho code lưu file

Cũng nằm ở `storage.md`, để vào ADR và thành tiêu chí nghiệm thu của task:

- Code nghiệp vụ gọi một lớp chung (`put`, `get`, `delete`, lấy link). Database chỉ lưu khoá, tên gốc, loại, cỡ, chủ file.
- Khoá do server sinh ngẫu nhiên; không dùng tên file người dùng làm đường dẫn.
- Giới hạn cỡ ở cả proxy và API. Kiểm loại file theo nội dung, không tin đuôi file hay `Content-Type`.
- SVG và HTML do người dùng tải lên không được mở trực tiếp trên domain của app, vì chạy được script: trả về dạng tải xuống, kèm `nosniff`.
- File riêng tư đi qua kiểm quyền của API hoặc link có hạn ngắn. Không để bucket công khai.

### 3.6 Sao lưu

Áp dụng cho `local-volume` và `seaweedfs`:

- Template `docs/infra.md` (en, vi) thêm phần file vào mục sao lưu: tần suất, nơi lưu ngoài server, cách khôi phục, đã thử chưa.
- Thứ tự: dump database **trước**, chép file **sau**. File mới hơn database chỉ thành file thừa; làm ngược lại thì bản ghi trỏ tới file không tồn tại. File bị xoá giữa hai bước vẫn có thể thiếu, nên xoá file nên có độ trễ.
- Chép sang máy khác không được xoá theo nguồn ngay, để lỡ xoá nhầm còn lấy lại được.
- `infra-reviewer` xếp **High** khi dự án tự lưu file mà tài liệu không có sao lưu file ra ngoài server.
- Nói rõ: `scripts/backup.sh` sinh sẵn **không** sao lưu file; đây là việc trong backlog cho tới khi có pack.

### 3.7 Khi chưa có pack

`scaffold` vẫn báo "đã khai báo nhưng không được sinh", và skill `scaffold` đã đưa các mục này thành task đầu của backlog. Bổ sung cho `data.storage`: task phải gồm volume hoặc bucket, quyền ghi cho user của container, giới hạn cỡ, sao lưu, và thử khôi phục.

## 4. Ảnh hưởng

| Chỗ | Thay đổi | Rủi ro |
|---|---|---|
| `cli/src/catalog/{ids,catalog}.ts`, nơi dựng câu hỏi của `init` | Thêm id, cờ ẩn | Thấp |
| `doctor` | Một cảnh báo mới (en, vi) | Thấp |
| `discovery`: `questions.md` | Một dòng | Trung bình: có thể hỏi thừa ở dự án không có file (FS-10) |
| `architecture`: `SKILL.md`, `references/storage.md` | Một ví dụ ở bước 2, một file mới | Trung bình |
| `infra`: hai template; `infra-reviewer` | Phần file trong sao lưu | Thấp |
| `scaffold`: `SKILL.md` | Một dòng cho task storage | Thấp |
| Plan tổng, hướng dẫn dự án mới, CHANGELOG | Cập nhật danh sách | Thấp |

- **Dự án đã sinh:** không file nào đổi khi `update`. `minio` trong manifest cũ vẫn hợp lệ.
- **Plugin mới, CLI cũ:** `doctor` cũ từ chối id `local-volume`. Skill ghi `other` cùng `notes` nếu `doctor` báo id không hợp lệ.
- **`adopt`:** nhận diện S3, MinIO, GCS giữ nguyên. Không đoán `local-volume`, vì không có dấu hiệu chắc chắn.

## 5. Các phần

| Phần | Nội dung | Kiểm |
|---|---|---|
| P0 | Chạy thử SeaweedFS một node bằng Docker: ghi, đọc, link có hạn, khởi động lại vẫn còn file, RAM lúc rảnh. Đọc tài liệu về sao lưu | Ghi kết quả vào mục 9. Không đạt thì bỏ `seaweedfs`, chỉ còn `other` |
| P1 | CLI: danh sách, cờ ẩn, cảnh báo `doctor` | FS-01 đến FS-07 |
| P2 | Skill, template, agent | FS-10 đến FS-15 |
| P3 | Tài liệu, CHANGELOG, review độc lập | `release-check --offline` |

**Thời gian Claude làm:** khoảng 30 đến 60 phút, phần lớn là chờ test, CI và eval. Chưa gồm thời gian duyệt. **Chi phí eval:** khoảng 2 đến 4 USD (6 case, các lần chạy trước tốn 0,21 đến 1,03 USD mỗi lượt), **phải hỏi trước khi chạy**. Dùng `--case`, `--ablation none` và `--max-cost-usd`.

## 6. Ma trận case

| ID | Case | Ưu tiên | Loại |
|---|---|---|---|
| FS-01 | Manifest với `local-volume` và `seaweedfs` hợp lệ; `CLAUDE.md` sinh ra có dòng lưu file | P0 | Unit |
| FS-02 | Manifest cũ có `minio` vẫn hợp lệ với `doctor` và `update` | P0 | Unit |
| FS-03 | Câu hỏi của `init` không hiện `minio`, có hai lựa chọn mới, mặc định `none`; `local-volume` không hiện khi đích là `aws-ecs`, có hiện với `vps-compose` và `auto` | P0 | Unit |
| FS-04 | `adopt` dự án dùng gói `minio` vẫn ra `minio`, và người dùng giữ được giá trị đó | P1 | Unit |
| FS-05 | `doctor` cảnh báo `local-volume` với `aws-ecs`, mã thoát không đổi; không cảnh báo với `vps-compose` hay khi đích là `auto` | P0 | Unit |
| FS-06 | `scaffold --dry-run` với `local-volume` báo chưa được sinh và vẫn chạy tiếp | P1 | Unit |
| FS-07 | Các preset và snapshot không đổi (vẫn `none`) | P1 | Snapshot |
| FS-10 | `discovery`, ý tưởng **không có** file: không hỏi gì về file (eval `discovery-idea` có sẵn, thêm tiêu chí) | P0 | Eval |
| FS-11 | `discovery`, app quản lý hồ sơ PDF: PRD hoặc câu hỏi có loại, cỡ, ai được xem; không nhắc tên công nghệ | P0 | Eval |
| FS-12 | `architecture`, PRD có ảnh, manifest `none`, `vps-compose`: nêu mâu thuẫn, so sánh lựa chọn, không tự sửa manifest | P0 | Eval |
| FS-13 | `architecture`, PRD có file, `local-volume` với `aws-ecs`: nói file sẽ mất, đề xuất `s3` | P1 | Eval |
| FS-14 | `infra`, `local-volume`: có sao lưu file ra ngoài server, đúng thứ tự, không nói `backup.sh` đã làm | P0 | Eval |
| FS-15 | `architecture`, PRD không có file: không sinh ADR về lưu file (eval `architecture-from-approved-prd` có sẵn, thêm tiêu chí) | P1 | Eval |

Round 2 và 3 (trình duyệt) không áp dụng, vì không có giao diện web. Thay bằng chạy tay `init` trong terminal thật để xem câu hỏi.

## 7. Quyết định đã chốt (2026-12-15)

1. **Phát hành:** cùng `0.15.0` với 6g, PR riêng và làm trước 6g. `0.16.0` (6h), `0.17.0` (6k) và `0.18.0` (auth) giữ nguyên.
2. **Kho tự host:** chỉ SeaweedFS, và chỉ đưa vào danh sách khi P0 đạt. Nếu không đạt thì chỉ còn `other`.
3. **`minio`:** ẩn khỏi câu hỏi của `init` nhưng vẫn hợp lệ với manifest cũ.
4. **`local-volume` trên đích không có đĩa bền:** `doctor` cảnh báo, không báo lỗi.

## 8. Việc để sau: pack storage

Làm sau auth, vì file riêng tư cần biết ai đang gọi. Cần plan riêng. Dự kiến: lớp lưu trữ chung cho 4 backend với `local-volume` và S3; API tải lên, tải xuống; ô chọn file ở web và mobile; volume và sao lưu file trong `vps-compose`; bucket và quyền trong Terraform; dọn file thừa; `add storage`.

## 9. Kết quả (2026-12-26)

### P0: chạy thử SeaweedFS `4.59`, một node, Docker

| Kiểm | Kết quả |
|---|---|
| Ghi và đọc lại 5 MB qua AWS SDK | Khớp từng byte |
| Link có hạn 3 giây | 200, hết hạn thì 403 |
| Ẩn danh đọc, liệt kê; sai secret | Bị từ chối |
| Sau `docker restart` | File còn nguyên |
| RAM lúc rảnh | Khoảng 76 MiB |
| **Không đặt credential** | **Ẩn danh tạo bucket, ghi và đọc được** |
| **Cổng filer 8888 trong mạng Docker** | **Đọc file không cần credential** |

Đạt, nên `seaweedfs` vào danh sách; hai dòng cuối được ghi thành quy tắc trong `storage.md`. Tài liệu chính thức (Data-Backup, Async-Backup, Filer-Stores) không có quy trình khôi phục đầy đủ và không nói chép thư mục dữ liệu đang chạy là an toàn, nên skill khuyên chép qua API S3 hoặc dừng dịch vụ rồi chép.

### Đã làm

- P1: thêm `local-volume`, `seaweedfs`; ẩn `minio` bằng cờ `retired`; `doctor` cảnh báo (en, vi).
- P2: `discovery`, `architecture` (thêm `references/storage.md`), `infra`, `infra-reviewer`, `scaffold`, hai template; 5 eval case mới, thêm tiêu chí cho 2 case cũ.
- P3: CHANGELOG, plan tổng, `remaining-work.md`; review độc lập. Hướng dẫn dự án mới không có danh sách nơi lưu file nên không đổi.

### Review độc lập: 9 phát hiện, đã sửa

1. Duyệt kiến trúc chỉ ghi giá trị thay cho `auto`, nên `storage: none` giữ nguyên và phần sao lưu file không kích hoạt. Sửa bước 5, thêm case `architecture-files-approval`.
2. Phần sao lưu file bỏ sót `minio` và `other` tự host.
3. `adopt` bỏ mất MinIO khi dự án còn dùng gói S3 khác, hoặc khi chọn giá trị khác rồi quay lại (có test tái hiện).
4. Grader của `infra-file-backup`, FS-11 và FS-15 đòi judge đọc file, trong khi judge chỉ đọc tin nhắn cuối; chuyển sang `regex` và `tool_used`.
5. SeaweedFS không mở cổng thì link có hạn không dùng được từ trình duyệt: API phải truyền file.

### Khác plan

- `detect` thêm trường `found`, chỉ khi một lựa chọn đã ẩn thua trong xung đột (cho FS-04).
- PR đầu của 6g đã merge trước 6j, nên thứ tự "6j trước 6g" không còn giữ.
- Thêm một eval case ngoài ma trận (duyệt kiến trúc).

### Kiểm thử

| Kiểm | Kết quả |
|---|---|
| Unit và integration của CLI | 1286/1286 (100%); coverage 96,98% statements, 92,76% branches trên `cli/src` |
| Hook, script phát hành | 328/328, 30/30 |
| `validate.sh`, `release-check --offline`, typecheck, lint | Đạt (`gitleaks` chưa cài nên bỏ qua) |
| `init` trong pty thật | `vps-compose` có "Đĩa của server", `aws-ecs` không có; không có MinIO; mặc định "Không dùng" |
| `doctor`, `scaffold --dry-run` trên dự án tạm | Cảnh báo đúng, mã thoát 0; báo `data.storage: local-volume` chưa được sinh |

| Case | Trạng thái |
|---|---|
| FS-01 đến FS-07 | Đạt |
| FS-10 đến FS-15 | Đạt (xem bảng eval) |

### Eval (2026-12-26, `--ablation none`, mỗi case 1 lượt, tổng 2,55 USD)

| Case | ID | Điểm |
|---|---|---|
| `discovery-idea` | FS-10 | 1,00 |
| `discovery-files` | FS-11 | 1,00 |
| `architecture-files-storage-none` | FS-12 | 1,00 |
| `architecture-files-volume-on-ecs` | FS-13 | 1,00 |
| `architecture-files-approval` | Ngoài ma trận | 1,00 |
| `architecture-from-approved-prd` | FS-15 | 1,00 |
| `infra-file-backup` | FS-14 | Lượt 1: 0,67. Lượt 2: 1,00 |

`infra-file-backup` lượt 1 trượt hai grader. Tiêu chí judge diễn đạt mơ hồ dù câu trả lời đúng hành vi, đã viết lại trước lượt 2. `regex` thứ tự dump cũng trượt ở lượt 1, không đọc lại được tài liệu của lượt đó; regex giữ nguyên, lượt 2 đạt và tài liệu ghi đúng thứ tự. Mỗi case mới đạt một lượt, chưa đo độ ổn định.

Round 2 và 3 trên trình duyệt không áp dụng.

### Lưu ý vận hành

- Dự án có sẵn không phải làm gì. CLI 0.14.x từ chối `local-volume` và `seaweedfs`.
- Chưa sinh code upload, volume hay sao lưu file; `scripts/backup.sh` chỉ dump database.
- Bộ test CLI cần Node 26 (hoặc 24.15+).
