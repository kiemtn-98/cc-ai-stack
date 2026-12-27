# Plan: tách tài khoản database của API trên AWS

- **Trạng thái:** Đã duyệt và triển khai 2026-12-27 (theo hai đề xuất ở mục 8), đã review độc lập; chưa chạy trên AWS thật. Đã merge (PR #137), chưa phát hành
- **Ngày tạo:** 2026-12-27
- **Nguồn:** [`plan-db-runtime-role.md`](plan-db-runtime-role.md) mục 1 (phần AWS để ngoài phạm vi), [`remaining-work.md`](remaining-work.md) mục 3
- **Cỡ task:** **M**, một PR, bắt buộc review độc lập (đụng quyền database, IAM và đường deploy)

## 1. Mục tiêu

Trên `aws-ecs`, API kết nối RDS bằng tài khoản `app_api`, chỉ đọc và ghi dữ liệu. Migration vẫn dùng tài khoản chủ `app`. Kết quả giống `vps-compose`.

**Xong khi:**

1. API không tạo, sửa, xoá được bảng và không tạo được tài khoản. Container `api` không nhận mật khẩu của `app`.
2. Bảng do migration mới tạo dùng được ngay.
3. Môi trường đang chạy chuyển sang được, không mất dữ liệu. Chưa `terraform apply` thì deploy dừng trước khi thay đổi gì.
4. Mật khẩu không nằm trong state, plan của Terraform, log của ECS hay log của database.
5. Rollback vẫn chạy và vẫn không đụng database.

**Ngoài phạm vi:** đăng nhập RDS bằng IAM; tách execution role theo service; quyền ghi của `app_api` vào bảng lịch sử migration (VPS cũng còn); database local và CI của dự án (vẫn một tài khoản).

## 2. Hiện trạng

Đọc code ngày 2026-12-27. Đường dẫn tính từ `cli/assets/stacks/`; `modules/app` là `infra-aws-terraform/overlay/infra/terraform/modules/app`.

- `modules/app/database.tf` tạo RDS với tài khoản chủ `app` và một secret `<name>/<env>/database-url`.
- `modules/app/ecs.tf` đưa secret đó vào cả task `api` lẫn task `migrate`. Lỗi SQL injection ở API có thể xoá toàn bộ bảng.
- RDS nằm trong subnet riêng, chỉ nhận kết nối từ security group của `api`. GitHub Actions và máy cá nhân không vào được, nên SQL tạo tài khoản phải chạy trong một task ECS.
- `aws-deploy.sh` lấy task definition mới nhất và chỉ đổi image. Secret mới chỉ có hiệu lực sau `terraform apply` rồi deploy.
- `aws-rollback.sh` lấy task definition mà service **đang chạy** và chỉ đổi image, nên giữ nguyên tài khoản đang dùng.
- Task role của ứng dụng chưa có quyền nào, nên code API không tự đọc được secret của `app`.

### Đã thử trên Postgres 17 (container tạm)

Tài khoản chủ được mô phỏng theo RDS: không phải superuser, có `CREATEROLE`.

| Thử | Kết quả |
|---|---|
| Câu `ALTER ROLE … NOSUPERUSER …` của `db-role.sh` bản VPS | **Bị từ chối**: chỉ superuser được đổi thuộc tính này |
| `SET log_statement`, `log_min_duration_statement`, `log_min_error_statement` (cách VPS giấu mật khẩu) | **Bị từ chối** |
| `\password app_api` của `psql`, mật khẩu qua stdin, không có TTY | Được. Với `log_statement=all`, log chỉ có chuỗi băm SCRAM. Hai lần nhập khác nhau thì exit 1 |
| Cấp quyền chỉ trên bảng mà `app` sở hữu, khi có view của extension thuộc tài khoản khác | Không lỗi, không cảnh báo |
| `app_api` đọc, ghi bảng cũ, bảng tạo sau và bảng ở schema tạo sau | Được |
| `app_api` chạy `CREATE`, `ALTER`, `DROP`, `TRUNCATE`, `CREATE ROLE`, `SET ROLE app`, `COPY … TO PROGRAM` | Đều bị từ chối |

**Hệ quả:** không dùng lại nguyên `db-role.sh` của VPS được. Phần tạo tài khoản và default privileges thì giống.

### Theo tài liệu AWS

- `dependsOn` giữa các container có `startTimeout` tối đa 120 giây. Migration có thể chạy lâu hơn, nên không đặt "bật tài khoản" thành container chờ migration trong cùng task.
- Đưa một khoá JSON của secret vào biến môi trường cần Fargate platform `1.4.0` trở lên.
- Task đang chạy không nhận giá trị mới khi secret đổi; phải khởi động task mới.

**Chưa kiểm trên AWS thật:** RDS thật có thể khác mô phỏng, và cả đường deploy AWS của repo chưa từng chạy trên tài khoản thật (việc #7).

## 3. Thiết kế

### 3.1 Tài khoản và secret

| Tài khoản | Dùng cho | Secret |
|---|---|---|
| `app` (có sẵn) | task `migrate`, task `db-role` | `<name>/<env>/database-url`, giữ nguyên |
| `app_api` (mới) | task `api` | `<name>/<env>/api-database-url`, JSON có hai khoá `url` và `password` |

- Mật khẩu của `app_api` do `ephemeral "random_password"` sinh và ghi bằng `secret_string_wo`, như mật khẩu hiện có. Người dùng không phải đặt gì.
- Biến mới `api_db_password_version` (mặc định 1), khai ở module và `env/main.tf`. `main.tf` của môi trường đã có thì `update` không ghi, nên giá trị mặc định phải đủ dùng.
- Giữ nguyên tên secret cũ: task đang chạy còn tham chiếu tới nó, đổi tên sẽ làm task không khởi động lại được.

### 3.2 Task `db-role`

Task definition mới `<prefix>-db-role`, image `public.ecr.aws/docker/library/postgres:17-alpine` (có sẵn `psql`), cùng network với `migrate`. Script nằm ở `modules/app/db-role.sh`, Terraform nạp bằng `file()`. Biến `ACTION` chọn bước:

1. **`prepare`** (trước migration), trong một transaction:
   - Chưa có `app_api` thì tạo `NOLOGIN`, rồi cấp quyền trên schema, bảng, sequence mà `app` sở hữu.
   - Đặt `ALTER DEFAULT PRIVILEGES FOR ROLE app` cho bảng, sequence, schema tạo sau.
2. **`enable`** (sau migration, trước khi đổi service):
   - Đặt mật khẩu bằng `\password` qua stdin, rồi `ALTER ROLE app_api LOGIN`.
   - Đăng nhập thử bằng `url` của API và kiểm tài khoản không có thuộc tính đặc biệt. Sai thì task lỗi, service chưa đổi.

Chia hai bước vì cùng lý do với VPS: migration có thể `REVOKE` trên bảng riêng, và migration lỗi khi đang xoay mật khẩu thì API cũ không bị ảnh hưởng. Chỉ cấp quyền hàng loạt lúc tạo tài khoản, để không xoá mất `REVOKE`.

Cái giá: mỗi lần deploy chạy thêm hai task ngắn.

### 3.3 `aws-deploy.sh`

Thứ tự mới: kiểm image → **kiểm Terraform đã apply** → snapshot → đăng ký task definition → **`prepare`** → migration → **`enable`** → `api`, `web` → health check.

- Kiểm Terraform: `DATABASE_URL` của `api` phải trỏ tới secret khác của `migrate`, và family `db-role` phải tồn tại. Không đạt thì dừng, hướng dẫn chạy `terraform apply`. Cách này giống bước kiểm `JWT_SECRET` đang có.
- Tách đoạn "chạy task, chờ, kiểm exit code, in log" thành hàm trong `aws-lib.sh`, dùng cho cả ba lần chạy. Giữ nguyên cách xử lý migration chạy quá lâu.
- Thông báo lỗi nói rõ bước nào lỗi. `enable` lỗi: migration đã áp dụng, bản cũ vẫn chạy.
- `aws-rollback.sh`: không đổi.

### 3.4 IAM, log, network

- `deploy-role.tf`: `RunMigration` thêm family `db-role`. Không thêm wildcard.
- Execution role: thêm ARN secret mới vào `local.secret_arns`.
- Thêm log group `/ecs/<prefix>/db-role` (30 ngày).
- Security group: không đổi.

### 3.5 Phương án đã loại

| Phương án | Lý do loại |
|---|---|
| Provider `postgresql` của Terraform | Máy chạy `apply` không vào được RDS; mật khẩu dễ lọt vào state |
| Đăng nhập bằng IAM | Token hết hạn sau 15 phút; phải sửa cách kết nối của cả bốn backend |
| Gộp `prepare`, `migrate`, `enable` vào một task | Giới hạn chờ 120 giây (mục 2) |
| Chạy SQL bằng image của API | Image không có `psql`; phải viết riêng cho từng backend |
| Lambda | Thêm một loại hạ tầng chỉ để chạy vài câu SQL |

## 4. Chuyển môi trường đang chạy

1. `cc-ai-stack update`, xem diff, merge. **Merge module Terraform và `scripts/` cùng nhau.**
2. Lần deploy `dev` tự chạy sau khi merge sẽ dừng với hướng dẫn. Bản cũ vẫn chạy.
3. `terraform plan`, đọc kỹ, `terraform apply`. RDS không được có dòng thay thế.
4. Chạy lại deploy. Lần này tạo `app_api`, cấp quyền trên dữ liệu đang có rồi chuyển API.
5. Kiểm `dev` xong mới làm `prod`.

**Không** apply trước khi có script mới: script cũ sẽ đưa API sang `app_api` khi tài khoản chưa tồn tại.

**Xoay mật khẩu:**

- `app_api`: tăng `api_db_password_version`, apply, rồi deploy ngay. Từ lúc apply tới bước `enable`, task API mới khởi động sẽ không kết nối được; từ `enable` tới khi task mới chạy, task cũ không mở được kết nối mới. Nên làm lúc ít người dùng.
- `app`: tăng `db_password_version` rồi apply. Sau khi chuyển, việc này không còn ảnh hưởng API.

**Khôi phục từ snapshot:** snapshot RDS chứa cả tài khoản và quyền, nên không cần lệnh `restore` riêng như VPS. Lần deploy sau đặt lại mật khẩu hiện hành.

## 5. Các bước

1. Viết test trước (mục 6), thấy fail đúng lý do.
2. Terraform: `database.tf`, `ecs.tf`, `deploy-role.tf`, `variables.tf`, `env/main.tf`, `db-role.sh`, `security.tftest.hcl`.
3. Script: `aws-lib.sh`, `aws-deploy.sh`; mở rộng `ci/fake-aws/aws` và `ci/aws-deploy-e2e.sh`.
4. Thêm `ci/aws-db-role-e2e.sh`: chạy `db-role.sh` thật với Postgres 17 và tài khoản chủ không phải superuser; gọi nó trong `scaffold-e2e.yml`.
5. Tài liệu và quy tắc:
   - `runbook-deploy-aws.md` (en, vi): tài khoản, cách chuyển, xoay mật khẩu, `enable` lỗi.
   - Skill `infra` (`aws-ecs.md`), `dev-implement`; agent `infra-reviewer` (bỏ câu "AWS still shares one account").
   - `agent-rules` (en, vi, `rules.json`): quy tắc `app_api` áp dụng cho cả AWS.
   - `aws-sandbox-checklist.md`: thêm bước kiểm trên RDS thật.
6. Snapshot test, CHANGELOG (mục "action needed" cho AWS), `remaining-work.md`.
7. Review độc lập, rồi mở PR khi bạn yêu cầu.

## 6. Ma trận test

| ID | Case | Kiểm bằng | Mức |
|---|---|---|---|
| DA-01 | `api` dùng secret mới, `migrate` dùng secret cũ; `api` không tham chiếu secret của `app` | `terraform test` | P0 |
| DA-02 | Mật khẩu mới không nằm trong state | `terraform test` | P0 |
| DA-03 | Deploy role chạy được `db-role`, không thêm wildcard | `terraform test` | P0 |
| DA-04 | Thứ tự: snapshot → `prepare` → migration → `enable` → `api` → `web` | `aws-deploy-e2e` | P0 |
| DA-05 | Chưa apply Terraform: dừng trước snapshot, nêu cách sửa | `aws-deploy-e2e` | P0 |
| DA-06 | `prepare` lỗi: không chạy migration, không đổi service | `aws-deploy-e2e` | P0 |
| DA-07 | Migration lỗi: không chạy `enable` | `aws-deploy-e2e` | P0 |
| DA-08 | `enable` lỗi: không đổi service, thông báo đúng bước | `aws-deploy-e2e` | P0 |
| DA-09 | Rollback không chạy task nào, giữ secret của `app_api` | `aws-deploy-e2e` | P0 |
| DA-10 | Database có sẵn dữ liệu: `app_api` đọc, ghi được bảng cũ và bảng mới | `aws-db-role-e2e` | P0 |
| DA-11 | `app_api` bị từ chối các lệnh ở mục 2 | `aws-db-role-e2e` | P0 |
| DA-12 | Chạy `prepare` và `enable` hai lần không lỗi; giữ `REVOKE` của migration | `aws-db-role-e2e` | P0 |
| DA-13 | Có extension với view thuộc tài khoản khác: `prepare` không lỗi | `aws-db-role-e2e` | P1 |
| DA-14 | Mật khẩu không có trong log database (`log_statement=all`) và log của task | `aws-db-role-e2e` | P0 |
| DA-15 | Xoay mật khẩu: sau `enable` dùng được mật khẩu mới, mật khẩu cũ bị từ chối | `aws-db-role-e2e` | P1 |
| DA-16 | `url` sai mật khẩu: bước đăng nhập thử của `enable` lỗi | `aws-db-role-e2e` | P1 |
| DA-17 | `update` trên dự án AWS cũ: nhận file mới, không ghi `envs/` | Unit | P1 |
| DA-19 | Hai URL trỏ tới hai database: `prepare` và `enable` từ chối | `aws-db-role-e2e` | P0 |
| DA-18 | Chuyển thật, deploy và rollback trên RDS | Sandbox, làm tay | P0 trước khi dùng cho `prod` |

Không có giao diện, nên không có gì để test bằng Claude in Chrome và Playwright.

## 7. Rủi ro

| Rủi ro | Cách giảm |
|---|---|
| RDS thật khác mô phỏng | `enable` đăng nhập thử trước khi đổi service; DA-18 |
| Apply Terraform khi còn script cũ, hoặc chỉ merge một nửa | Runbook và CHANGELOG ghi thứ tự; script mới từ chối khi chưa apply. Trường hợp ngược lại script không tự chặn được |
| API đang tự tạo bảng, `TRUNCATE` hoặc refresh materialized view | Ghi trong CHANGELOG; chuyển việc đó vào migration |
| Không tải được image `postgres` từ ECR Public | Deploy dừng trước migration, bản cũ vẫn chạy |

**Quay lại một tài khoản:** revert module, `terraform apply`, rồi deploy bằng script cũ. Dữ liệu không đổi vì `app` vẫn là chủ. `app_api` còn lại trong database; muốn bỏ thì xoá tay.

## 8. Việc cần bạn quyết định

1. **Chưa apply Terraform thì deploy dừng** (đề xuất, giống `JWT_SECRET` và VPS), hay cảnh báo rồi chạy tiếp bằng tài khoản `app`? Chạy tiếp thì đỡ gián đoạn nhưng dễ để quên lỗ hổng.
2. **Merge trước khi thử trên AWS thật?** Đề xuất: merge khi CI xanh, giữ cảnh báo "chưa chạy trên AWS thật" trong runbook, và kiểm DA-18 cùng việc #7.

## 9. Kết quả (2026-12-27)

**Đã làm** (branch `feat/aws-db-runtime-role`): `db-role.sh` và task `db-role`, secret `api-database-url`, biến `api_db_password_version`, quyền `RunTask` cho deploy role, `aws-deploy.sh` và `aws-lib.sh`, runbook AWS (en, vi), skill `infra` và `dev-implement`, `infra-reviewer`, quy tắc cho agent, checklist sandbox, CHANGELOG, bước `aws-db-role-e2e` trong `scaffold-e2e.yml`.

**Thay đổi so với thiết kế:**

- `db-role.sh` từ chối khi hai URL trỏ tới hai database khác nhau (DA-19, từ review).
- `rules.json` không cần sửa: mẫu kiểm cũ vẫn khớp câu mới.
- `[C-DEP-01]` đổi theo cấu trúc mới: lệnh `run-task` nằm trong `aws-lib.sh`, nên test kiểm thứ tự `prepare` → migration → `enable` → service.

**Test:**

| Loại | Kết quả |
|---|---|
| CLI (vitest) | 1786/1786 (100%) |
| `terraform test`, Terraform 1.17.3 và OpenTofu 1.13.11 | 20/20 |
| `tflint`, `trivy` (HIGH, CRITICAL), `validate` | Sạch |
| `ci/aws-deploy-e2e.sh`, `ci/aws-db-role-e2e.sh` (preset `nest-next-aws`) | Pass toàn bộ |
| `shellcheck` 0.11.0 (bản của CI), lint, typecheck, `validate.sh` | Sạch (gitleaks chưa cài nên bỏ qua) |

Coverage của CLI: câu lệnh 96,82%, nhánh 92,09%, hàm 98,63%, dòng 98,24%. Script bash và Terraform không nằm trong số đo này.

**Theo case:** DA-01 đến DA-17 và DA-19 pass. **DA-18 (RDS thật) chưa chạy.** Không có giao diện nên không chạy vòng Claude in Chrome và Playwright.

**Chưa test:** `aws-deploy-e2e` với preset Spring và Gin (chờ CI); `terraform apply` trên tài khoản thật.

**Vận hành:**

- Sau `update`: merge module và `scripts/` cùng nhau, `terraform apply` từng môi trường, rồi deploy.
- Muốn xoay mật khẩu `app_api` trên môi trường cũ: thêm biến vào `envs/<env>/main.tf` theo runbook.
- Khôi phục sang instance mới: đổi địa chỉ trong cả hai secret.

### Review độc lập: "Fix then merge"

| Phát hiện | Xử lý |
|---|---|
| Khôi phục sang instance mới có thể để API và migration ở hai database | Đã sửa: script chặn, runbook ghi cách làm |
| Môi trường cũ xoay mật khẩu `app_api` không có tác dụng | Đã ghi các dòng phải thêm vào runbook, CHANGELOG, checklist |
| Không test nào kiểm cấu hình task `db-role` khớp với script | Đã thêm vào `terraform test` |
| Hai nhánh "không khởi động được", "vẫn đang chạy" của `db-role` chưa có test | Đã thêm vào `aws-deploy-e2e` |
| Cách quay lại một tài khoản thiếu cảnh báo | Đã bổ sung runbook (lệnh `restore-secret`, `import` chưa chạy thử) |
| `terraform.tfvars` thiếu biến mới | Đã thêm |
