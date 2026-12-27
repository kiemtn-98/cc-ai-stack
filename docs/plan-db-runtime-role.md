# Plan: API production không dùng tài khoản superuser của database (F-02)

- **Trạng thái:** Đã triển khai 2026-12-26 trên branch `feat/db-runtime-role` (tách từ `fix/ci-artifact-coverage`), đã review độc lập. Đã merge (PR #121), chưa phát hành
- **Ngày tạo:** 2026-12-26
- **Nguồn:** phát hiện F-02 ở [`plan-pilot-a7.md`](plan-pilot-a7.md) mục 8
- **Cỡ task:** **M**, một PR, có review độc lập (đụng quyền database và đường deploy)
- **Phụ thuộc:** làm trên branch mới từ `main` sau khi PR #120 merge. Nên xong trước 6a (auth), vì auth thêm bảng mới

## 1. Mục tiêu

Trên server `vps-compose`, API kết nối bằng tài khoản chỉ đọc và ghi dữ liệu. Migration, backup và khôi phục vẫn dùng tài khoản `app` như cũ.

**Xong khi:**

1. API không tạo, sửa, xoá được bảng, không tạo được tài khoản, không đọc file hay chạy lệnh trên máy chủ database.
2. Bảng do migration mới tạo dùng được ngay, không phải cấp quyền tay.
3. Server đang chạy chuyển sang được mà không mất dữ liệu. Thiếu biến mới thì deploy dừng trước khi thay đổi gì.
4. Rollback, backup, khôi phục vẫn chạy.

**Ngoài phạm vi:**

- AWS: API và migration cũng dùng chung tài khoản chủ của RDS (`modules/app/ecs.tf`, cùng secret `DATABASE_URL`). Cùng loại vấn đề nhưng cách tạo tài khoản khác hẳn, cần plan riêng.
- Database local và CI của dự án (mục 6, câu 2).
- Bỏ quyền superuser của chính tài khoản `app` (mục 3.1).
- Mã hoá và hẹn giờ backup (F-03).

## 2. Hiện trạng (đọc code và chạy thử 2026-12-26)

- `docker-compose.prod.yml` đặt `POSTGRES_USER: app`. Image Postgres biến tài khoản này thành **superuser**. Service `migrate` và `api` dùng cùng một `DATABASE_URL`.
- Hậu quả: một lỗi SQL injection ở API có thể xoá cả database, tạo tài khoản, đọc file và chạy lệnh trong container `db`.
- Cả bốn backend đều tách lệnh migration khỏi lệnh chạy API (`cli/src/scaffold/stacks.ts`), nên API không cần quyền đổi cấu trúc.
- `docker-compose.prod.yml`, `scripts/**` và `.env.prod.example` thuộc nhóm `tracked`: dự án cũ nhận thay đổi qua `cc-ai-stack update`. File `.env` trên server thì không bao giờ bị ghi đè.
- CI đã có `ci/deploy-e2e.sh`: deploy, rollback và migration lỗi trên VPS giả, với 5 preset đủ bốn backend.

**Chạy thử trên Postgres 17 trong container tạm:**

| Thử | Kết quả |
|---|---|
| Tài khoản mới đọc, ghi bảng có sẵn và bảng tạo sau đó, kể cả ở schema khác | Được |
| `CREATE`, `ALTER`, `DROP`, `TRUNCATE`, `CREATE ROLE`, `CREATE EXTENSION`, `COPY … TO PROGRAM`, `pg_read_file` | Đều bị từ chối |
| Chạy đoạn tạo tài khoản hai lần | Không lỗi |
| Khôi phục dump cũ (chưa có cấp quyền) đè lên database đang chạy | API vẫn đọc được |
| Khôi phục dump mới trên server **chưa có** tài khoản `app_api` | Lỗi `role "app_api" does not exist` ở từng lệnh cấp quyền; phải tạo tài khoản trước |

## 3. Thiết kế

### 3.1 Hai tài khoản

| Tài khoản | Dùng cho | Quyền |
|---|---|---|
| `app` (có sẵn) | `migrate`, `backup.sh`, khôi phục, `psql` tay | Giữ nguyên |
| `app_api` (mới) | `api` | Đăng nhập; `SELECT`, `INSERT`, `UPDATE`, `DELETE` trên bảng; dùng sequence; không có quyền đặc biệt nào |

Giữ `app` làm chủ sở hữu vì như vậy không phải chuyển chủ của dữ liệu đang có, và migration vẫn cài được extension. Mật khẩu của `app` không được đưa vào container `api`.

### 3.2 `scripts/db-role.sh`

Script idempotent, chạy SQL qua `docker compose exec -T db psql`, có hai bước:

1. **`prepare`** (sau backup, trước migration), trong một transaction:
   - Nếu chưa có `app_api`: tạo ở trạng thái `NOLOGIN`, cấp quyền trên mọi schema, bảng, sequence đang có.
   - Đặt `ALTER DEFAULT PRIVILEGES FOR ROLE app`, để bảng, sequence, schema tạo sau này tự có quyền.
2. **`enable`** (sau migration, ngay trước khi khởi động container mới): đặt `LOGIN` và mật khẩu lấy từ `.env`.

Lý do chia hai bước:

- Tạo tài khoản **trước** migration để migration có thể `REVOKE` trên bảng riêng (ví dụ nhật ký chỉ cho thêm).
- Đặt mật khẩu **sau** migration để khi đổi mật khẩu mà migration lỗi, API cũ vẫn kết nối được.
- Chỉ cấp quyền hàng loạt lúc tạo tài khoản, để lần deploy sau không xoá mất `REVOKE` của dự án.

Mật khẩu đi qua stdin, không nằm trên dòng lệnh. Script đặt `log_min_error_statement = panic` trong phiên đó để mật khẩu không vào log database khi có lỗi.

### 3.3 Biến mới `API_DB_PASSWORD`

- Trong `.env` trên server và `.env.prod.example`.
- `deploy.sh` và `rollback.sh` kiểm **trước khi thay đổi gì**: có giá trị, chỉ gồm chữ, số và `. _ ~ -` (dùng được trong URL và SQL), khác `POSTGRES_PASSWORD`. Sai thì dừng, báo tên biến và lệnh tạo (`openssl rand -hex 24`), không in giá trị.
- Trong compose viết `${API_DB_PASSWORD:-unset}`, không dùng `:?`. Compose đọc cả file ở mọi lệnh, nên `:?` sẽ làm hỏng `backup.sh` chạy bằng cron trên server chưa thêm biến.

### 3.4 Các file khác

- `rollback.sh`: chạy `prepare` rồi `enable` trước khi khởi động image cũ. Script vẫn không đụng tới dữ liệu; sửa lại câu "never touches the database" cho đúng.
- `runbook-deploy.md` (en, vi): biến mới, cách chuyển server đang chạy, đổi mật khẩu, và khi khôi phục trên server mới thì chạy `db-role.sh prepare` trước `pg_restore`.
- Skill `infra` (`vps-compose.md`): thêm biến vào danh sách `.env`; `infra-reviewer` kiểm API không dùng tài khoản chủ.
- Quy tắc về migration cho agent: API chạy bằng `app_api`; nếu migration nhắc tới tài khoản này thì phải kiểm nó tồn tại, vì local và CI không có.

### 3.5 Server đang chạy

1. Chạy `cc-ai-stack update`, xem diff, merge.
2. Thêm `API_DB_PASSWORD` vào `.env` trên server **trước** lần deploy kế tiếp.
3. Deploy như thường. Lần đầu tạo tài khoản và cấp quyền cho dữ liệu đang có.

Quên bước 2 thì deploy dừng với thông báo, bản cũ vẫn chạy.

### 3.7 Thay đổi so với thiết kế ban đầu (phát hiện khi code, 2026-12-26)

- **Khôi phục phải qua `db-role.sh restore <dump>`.** Thử trên Postgres 17: default privileges khiến bảng được `pg_restore` tạo lại nhận đủ bốn quyền, nên `REVOKE` của migration mất (`ar` thành `arwd`), cả khi khôi phục đè lên database đang chạy. Lệnh mới bỏ default privileges trong lúc khôi phục, chạy `pg_restore --single-transaction`, rồi đặt lại (kể cả khi khôi phục lỗi). Dump tạo trước khi có `app_api` được cấp quyền hàng loạt. Thay cho cách "chạy `prepare` rồi `pg_restore`" ở mục 3.4 và DR-12.
- `enable` đồng thời đặt `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS` cho `app_api`.
- `deploy.sh` báo riêng khi `enable` lỗi: bản cũ vẫn chạy.
- Branch tách từ `fix/ci-artifact-coverage` (PR #120 chưa merge) để tránh conflict.
- Câu hỏi mục 7: theo đề xuất (thiếu biến thì dừng; local và CI giữ một tài khoản).

## 4. Các bước

1. Viết test đơn vị và thêm case vào `ci/deploy-e2e.sh`, thấy fail đúng lý do.
2. `db-role.sh`, `lib.sh`, `deploy.sh`, `rollback.sh`, `docker-compose.prod.yml`, `.env.prod.example`.
3. Runbook, skill, `infra-reviewer`, quy tắc cho agent.
4. Chạy `ci/deploy-e2e.sh` trên máy với một preset; CI chạy đủ 5.
5. Snapshot, CHANGELOG (có mục vận hành), `plan-pilot-a7.md`, `remaining-work.md` (thêm việc AWS).
6. Review độc lập, rồi mở PR khi bạn yêu cầu.

## 5. Ma trận test

| ID | Case | Kiểm bằng | Mức |
|---|---|---|---|
| DR-01 | Compose sinh ra: `api` dùng `app_api`, `migrate` dùng `app`; `api` không nhận `POSTGRES_PASSWORD` | Unit | P0 |
| DR-02 | Thứ tự deploy: backup → `prepare` → migration → `enable` → khởi động | Unit (docker giả) | P0 |
| DR-03 | `API_DB_PASSWORD` thiếu, rỗng, có ký tự lạ, trùng `POSTGRES_PASSWORD` → dừng, chưa gọi docker, không in giá trị | Unit | P0 |
| DR-04 | Mật khẩu không xuất hiện trên dòng lệnh docker | Unit | P0 |
| DR-05 | Deploy lần đầu: `GET` và `POST /api/items` chạy bằng `app_api` | `deploy-e2e`, 5 preset | P0 |
| DR-06 | `app_api` không phải superuser; `CREATE TABLE`, `DROP TABLE`, `COPY … TO PROGRAM` bị từ chối | `deploy-e2e` | P0 |
| DR-07 | Migration mới thêm bảng: API dùng được ngay | `deploy-e2e` | P0 |
| DR-08 | Server cũ (API đang dùng `app`, có dữ liệu) chuyển sang: dữ liệu còn, API chạy | `deploy-e2e` | P0 |
| DR-09 | Migration lỗi khi đang đổi mật khẩu: API cũ vẫn chạy và kết nối mới được | `deploy-e2e` | P1 |
| DR-10 | Rollback sau khi chuyển; deploy lại cùng tag | `deploy-e2e` | P0 |
| DR-11 | `backup.sh` chạy được khi `.env` chưa có biến mới | Unit và `deploy-e2e` | P1 |
| DR-12 | `prepare` rồi khôi phục dump mới vào database trống: không lỗi, API đọc được | `deploy-e2e` | P0 |
| DR-13 | Migration `REVOKE` trên một bảng: lần deploy sau vẫn giữ | `deploy-e2e` | P1 |
| DR-14 | `update` trên dự án cũ: file chưa sửa được thay, đã sửa thì gộp hoặc báo | Unit | P1 |
| DR-15 | Mật khẩu không có trong log container `db`, kể cả khi SQL lỗi | `deploy-e2e` | P1 |

## 6. Rủi ro

| Rủi ro | Cách giảm |
|---|---|
| Dự án đang chạy có API tự tạo bảng, `TRUNCATE` hoặc refresh materialized view: sẽ bị từ chối | CHANGELOG và runbook ghi rõ; cách sửa là chuyển việc đó vào migration, hoặc cấp quyền riêng trong migration |
| Lỗi thiếu quyền chỉ lộ ra trên server, vì local dùng superuser | Quyền mặc định bao hết bảng mới; `deploy-e2e` kiểm; `dev` luôn deploy trước `prod` |
| Quên thêm biến trên server | Dừng trước khi thay đổi gì (DR-03) |
| Dự án đã tự tách tài khoản (như pilot) gặp xung đột khi `update` | `update` báo xung đột, không ghi đè; runbook ghi cách giữ bản của dự án |

## 7. Việc cần bạn quyết định

1. **Server thiếu `API_DB_PASSWORD`:** deploy dừng và hướng dẫn thêm (đề xuất, giống `DEPLOY_ENV` ở `0.14.2`), hay script tự sinh mật khẩu và ghi vào `.env`?
2. **Local và CI của dự án:** giữ một tài khoản (đề xuất, đơn giản), hay cũng tách để lỗi thiếu quyền lộ sớm hơn? Tách thì phải sửa thêm compose local, `ci.yml` và cấu hình test của bốn backend.

## 8. Kết quả

**Đã làm:** `db-role.sh` (`prepare`, `enable`, `restore`), `deploy.sh`, `rollback.sh`, `lib.sh`, compose prod, `.env.prod.example`, runbook (en, vi), skill `infra` và `dev-implement`, `infra-reviewer`, quy tắc cho agent, CHANGELOG, test.

**Test:**

| Loại | Kết quả |
|---|---|
| CLI (vitest) | 1467/1467 (100%) |
| Hook, release | 328/328, 30/30 |
| Lint, typecheck, `validate.sh` | Sạch (gitleaks chưa cài nên bỏ qua) |
| `ci/deploy-e2e.sh`, preset `nest-next-pg` | Pass toàn bộ (chạy lại sau khi sửa theo review) |

Coverage của CLI: câu lệnh 97,02%, nhánh 92,93%, hàm 98,51%, dòng 98,46%. Script bash không nằm trong số đo này; chúng được kiểm bằng test hành vi với docker giả và bằng `deploy-e2e`.

Kết quả theo case: DR-01 đến DR-15 pass (DR-05 đến DR-10, DR-13, DR-15 chỉ trên preset `nest-next-pg`).

**Test đã sửa theo thiết kế mới:** test rollback đổi từ "không chạy gì trong database" sang "chỉ chạy `psql` của `db-role.sh`"; fixture của `deploy-guard` thêm `API_DB_PASSWORD` (assertion giữ nguyên).

**Chưa test:**

- `deploy-e2e` cho 4 preset còn lại (FastAPI, Spring, Gin, và preset Nest thứ hai): chờ CI. Cách viết migration của từng backend trong script chưa chạy lần nào ngoài Prisma.
- `shellcheck` (máy chưa cài): CI chạy.
- Không có giao diện nên không chạy vòng Claude in Chrome và Playwright.

**Vận hành:** thêm `API_DB_PASSWORD` vào `.env` của từng server trước lần deploy kế tiếp; merge compose, `scripts/` và `.env.prod.example` cùng nhau; khôi phục bằng `db-role.sh restore`.

**Còn lại:** `app_api` vẫn ghi được vào bảng lịch sử migration (`_prisma_migrations`, `flyway_schema_history`, …); AWS chưa đổi.

### Review độc lập (2026-12-26): "Fix then merge"

| Phát hiện | Xử lý |
|---|---|
| Skill `dev-deploy` còn chỉ khôi phục bằng `pg_restore` | Đã sửa |
| Khôi phục khi database có bảng mới hơn dump: có khoá ngoại thì dừng (không đổi gì), không có thì bảng còn lại làm lần deploy sau lỗi | Ghi cách xử lý vào runbook, thêm thông báo lỗi. Tự xoá bảng thừa: **chờ quyết định**, vì là xoá dữ liệu |
| Runbook khuyên thử vào database tạm nhưng `restore` chỉ ghi vào `app` | Thêm lệnh cho database tạm |
| Khôi phục dump cũ cấp lại quyền cho bảng mới hơn đã bị `REVOKE` | Đã sửa: chỉ cấp cho bảng `app_api` chưa có quyền nào; thêm case vào `deploy-e2e` |
| Merge thiếu file (`deploy.sh` cũ với compose mới) làm API mất kết nối | Chưa xử lý: chỉ có cảnh báo trong runbook và CHANGELOG |
