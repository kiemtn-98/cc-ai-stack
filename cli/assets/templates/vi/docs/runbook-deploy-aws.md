# Runbook deploy: {{name}}

Sinh cho `infra.target: aws-ecs` (ECS Fargate, RDS PostgreSQL, Terraform). Môi trường, secret và người duyệt của dự án nằm ở `docs/infra.md`; phần chung trong `docs/runbook.md` vẫn áp dụng.

> **Chưa chạy trên tài khoản AWS thật.** Terraform và các script mới được kiểm tra không cần AWS (`validate`, `terraform test`, `aws` CLI giả). Hãy chạy `terraform apply` đầu tiên trên tài khoản sandbox và đọc kỹ từng plan; báo lại nếu có gì lỗi.

Hai việc tách biệt, có chủ ý:

- **Hạ tầng** (`infra/terraform`): người chạy `terraform apply` sau khi đọc plan. CI không bao giờ apply.
- **Bản phát hành** (`scripts/aws-deploy.sh`): GitHub Actions (`.github/workflows/deploy.yml`) chạy script bằng OIDC, không lưu access key; làm tay thì chạy cùng script đó. Task definition của service thuộc về script này nên `terraform apply` về sau không kéo service về image cũ.

Cần: tài khoản AWS, `terraform` (>= 1.11) hoặc `tofu`, `aws` CLI v2, `jq`, `gh`. Chi phí nằm ở `docs/infra.md`; khoảng 45-55 USD/tháng cho `dev`{{#if prodByHand}}, `prod` cao hơn khi có NAT gateway{{/if}}.

{{#if prodPipeline}}## Ai deploy được `prod` từ GitHub

Repo private không có đủ lớp bảo vệ ở mọi gói GitHub (repo public thì có đủ):

| Repo private, gói | Environment cùng secret, variable riêng | Required reviewers |
|---|---|---|
| Free | không | không |
| Pro, Team | có | không |
| Enterprise | có | có |

Vì vậy `prod` **không** được deploy từ GitHub, trừ khi repository variable `PROD_DEPLOY` bằng `github` (Settings, Secrets and variables, Actions, Variables; hoặc `gh variable set PROD_DEPLOY --body github`). Chỉ đặt khi environment `prod` có required reviewer bảo vệ. Chưa đặt thì tag `v*` kết thúc kèm cảnh báo còn chạy tay `prod` sẽ fail; hãy deploy `prod` bằng tay. Đừng bao giờ đặt khoá `prod` vào repository secret: run nào cũng đọc được và không ai duyệt.

Gói không có environment thì chỉ có một bộ repository variable, nên GitHub chỉ deploy được một môi trường (`dev`); `aws-deploy.sh` từ chối `NAME_PREFIX` của môi trường khác. Chưa kiểm được repo như vậy có assume được deploy role hay không.

{{/if}}## Lần đầu

1. **Bootstrap** (một lần cho mỗi tài khoản AWS, bằng credential của bạn): `cd infra/terraform/bootstrap && terraform init && terraform apply`. Nó tạo bucket state và GitHub OIDC provider (đặt `create_github_oidc_provider=false` nếu tài khoản đã có). **Giữ file `terraform.tfstate` của thư mục này**: đó là bản ghi duy nhất của các tài nguyên đó.
2. **Từng môi trường** (`dev`{{#if prodByHand}}, rồi `prod`{{/if}}): sửa `infra/terraform/envs/<env>/terraform.tfvars` (tối thiểu `github_repository` dạng `owner/repo`; `domain` và `hosted_zone_id` nếu cần HTTPS). Sau đó:
   ```
   cd infra/terraform/envs/<env>
   terraform init -backend-config="bucket=<output state_bucket của bootstrap>" -backend-config="region=<region>"
   terraform plan      # đọc kỹ
   terraform apply
   ```
   Các service khởi tạo với 0 task; lần deploy đầu tiên mới bật chúng.
3. **Biến GitHub**, cho từng environment (nguồn là output của apply):
   `terraform output -json github_variables | jq -r 'to_entries[] | "\(.key)=\(.value)"' | gh variable set --env <env> -f -`
   {{#if prodPipeline}}Muốn deploy `prod` từ GitHub thì bật **required reviewers** ở Settings, Environments, rồi đặt `PROD_DEPLOY` (mục trên): người duyệt đó là lớp phê duyệt duy nhất của `prod`, vì quy tắc nhánh của environment kiểm tra nhánh khởi chạy, không kiểm tra input `ref` của lần chạy tay. {{/if}}{{#if prodOnlyByHand}}Bỏ qua `prod`: export các giá trị của nó trong shell của bạn khi deploy bằng tay. {{/if}}{{#if noProdPipeline}}Gói GitHub không có environment (Free, repo private) thì đặt repository variable, chỉ cho một môi trường: `aws-deploy.sh` từ chối `NAME_PREFIX` của môi trường khác. Chưa kiểm được repo như vậy có assume được deploy role hay không. {{/if}}Có Sentry thì DSN phía trình duyệt (`NEXT_PUBLIC_SENTRY_DSN` hoặc `VITE_SENTRY_DSN`) là variable của repository: nó được build vào image web.
4. **Sentry** (nếu bật): điền DSN vào secret `<name>/<env>/sentry-dsn` trong Secrets Manager trước lần deploy đầu.
5. **HTTPS**: khi có `domain`, apply chờ chứng chỉ ACM, được xác thực qua hosted zone. Không có domain thì app trả lời HTTP trên DNS của load balancer (output `app_url`); chỉ `dev` được làm vậy, trừ khi đặt `allow_plain_http = true`.

## Deploy

- Tự động: push lên `main` {{#if devPipeline}}deploy `dev`{{/if}}{{#if noDevPipeline}}không deploy gì (`dev` không deploy từ GitHub){{/if}}{{#if prodPipeline}}; tag `v*` deploy `prod` sau khi được duyệt, chỉ khi `PROD_DEPLOY=github`{{/if}}.
{{#if prodOnlyByHand}}- `prod` của dự án này chỉ deploy bằng tay (ý cuối của danh sách này): tag `v*` không deploy gì và Actions không có lựa chọn `prod`. Nếu trước đây từng deploy nó từ GitHub, hãy xoá secret và variable của nó ở đó: chạy trên commit cũ thì vẫn dùng workflow của commit đó.
{{/if}}- Chạy tay: Actions, `deploy`, "Run workflow", chọn môi trường.
- Làm tay: có credential của môi trường và đã export các biến của nó, chạy `bash scripts/aws-deploy.sh <env> <image-tag>`. Image phải có sẵn trong ECR. Mỗi môi trường có repository riêng, nên {{#if prodByHand}}deploy tay `prod` thì {{/if}}đăng nhập trước (`aws ecr get-login-password | docker login --username AWS --password-stdin <registry>`), rồi `docker build --platform linux/amd64 --provenance=false -f apps/api/Dockerfile -t <ECR_PREFIX>-api:<image-tag> .` và `docker push`, làm tương tự với `apps/web/Dockerfile` cho `-web` (thêm các `--build-arg` mà `deploy.yml` truyền).

Script: kiểm tra image, **chụp snapshot RDS** (`<name>-<env>-predeploy-<tag>`) và chờ xong, đăng ký task definition mới (chỉ đổi image), **chuẩn bị tài khoản database của API**, **chạy migration trong một task riêng** và dừng nếu lỗi, **bật tài khoản**, cập nhật `api` rồi `web`, chờ ổn định, kiểm tra `/api/health` và trang chủ. Giữ 5 snapshot `predeploy` mới nhất, không bao giờ xoá snapshot tự động hay snapshot của bạn.

## Tài khoản database

| Tài khoản | Dùng cho | Quyền |
|---|---|---|
| `app` | migration và task `db-role` | mọi thứ trong database; sở hữu các bảng |
| `app_api` | API | đọc, thêm, sửa, xoá dòng dữ liệu; không gì khác |

Terraform sinh cả hai mật khẩu vào Secrets Manager (`database-url` và `api-database-url`), không ai phải gõ. Database chỉ vào được từ các task, nên mỗi lần deploy chạy task một lần `db-role` (`infra/terraform/modules/app/db-role.sh`) trước migration (tạo tài khoản, cấp quyền dữ liệu) và sau migration (đặt mật khẩu, cho đăng nhập, đăng nhập thử để kiểm). Bước nào lỗi thì service không đổi. Log: `aws logs tail /ecs/<NAME_PREFIX>/db-role`.

- Đổi cấu trúc thì làm trong migration: API không tạo, sửa, xoá, truncate được bảng, cũng không refresh được materialized view.
- Bảng mà API chỉ được thêm: `REVOKE UPDATE, DELETE ON <bảng> FROM app_api` trong migration của nó. Máy dev và CI không có tài khoản này nên phải kiểm: `DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_api') THEN REVOKE UPDATE, DELETE ON <bảng> FROM app_api; END IF; END $$;`
- Snapshot chứa cả tài khoản và quyền, nhưng hai secret chứa địa chỉ database: xem "Backup và khôi phục" bên dưới.

**Môi trường dựng trước khi có `app_api`** (sau `cc-ai-stack update`):

1. Merge module Terraform và `scripts/` cùng nhau. Lần deploy kế tiếp dừng kèm thông báo, bản cũ vẫn chạy.
2. `terraform plan`, kiểm database không bị thay thế, rồi `terraform apply`.
3. Deploy lại. Lần này tạo `app_api`, cấp quyền trên dữ liệu đang có và chuyển API sang đó. Làm `dev` trước.
4. `update` không bao giờ ghi vào `envs/`, nên để sau này đổi được mật khẩu `app_api`, thêm đoạn dưới vào `envs/<env>/main.tf`, thêm `api_db_password_version = var.api_db_password_version` vào khối `module "app"`, và đặt giá trị trong `terraform.tfvars`. Thiếu các dòng này thì giá trị trong `terraform.tfvars` bị bỏ qua (Terraform chỉ cảnh báo):
   ```hcl
   variable "api_db_password_version" {
     type    = number
     default = 1
   }
   ```

Không apply module mới khi `scripts/aws-deploy.sh` còn là bản cũ: script cũ sẽ khởi động API với tài khoản chưa tồn tại. Muốn quay lại một tài khoản: revert module, apply, rồi deploy bằng script cũ; `app_api` còn trong database cho tới khi bạn xoá. Apply sẽ xoá secret mà API đang chạy còn đọc, nên **deploy ngay**: trước đó task khởi động sẽ lỗi. Ngoài `dev`, secret đã xoá giữ tên 7 ngày; muốn apply lại module mới trong thời gian đó thì chạy trước `aws secretsmanager restore-secret --secret-id <name>/<env>/api-database-url` và `terraform import module.app.aws_secretsmanager_secret.api_database_url <ARN của nó>`.

## Kiểm tra sau deploy

- `aws ecs describe-services --cluster <ECS_CLUSTER> --services api web --query 'services[].[serviceName,runningCount,desiredCount]'`
- `curl -fsS <APP_URL>/api/health` trả `ok`; mở trang chủ.
- Log: `aws logs tail /ecs/<NAME_PREFIX>/api --follow`.

## Rollback

`bash scripts/aws-rollback.sh <env> [image-tag]` đưa `api` và `web` về image trước (hoặc tag bạn chỉ định). **Không bao giờ động tới database.** Nếu migration cuối không tương thích với image cũ, phải khôi phục cả dữ liệu (bên dưới) và quyết định cùng team trước. Circuit breaker của ECS tự rollback một service khi task mới không bao giờ khoẻ; khi đó deploy báo lỗi.

## Khi migration lỗi

Deploy dừng trước khi service đổi, nên bản cũ vẫn chạy. Lỗi và các dòng log cuối được in ra; log đầy đủ: `aws logs tail /ecs/<NAME_PREFIX>/migrate`.

- Prisma (NestJS): mọi lần deploy sau bị từ chối (lỗi `P3009`) cho tới khi xử lý xong. Hoàn tác tay những gì migration đã đổi, rồi đánh dấu rolled back bằng một task riêng của family `migrate` với lệnh `node_modules/.bin/prisma migrate resolve --rolled-back <tên-migration>` (`aws ecs run-task --overrides` trên container `migrate`), hoặc từ máy kết nối được tới database.
- Alembic (FastAPI): migration chạy trong transaction và được hoàn tác. Sửa rồi deploy lại. Ngoại lệ là câu lệnh không chạy được trong transaction (như `CREATE INDEX CONCURRENTLY`): kiểm tra tay.
- Flyway (Spring Boot): trên PostgreSQL migration chạy trong transaction nên được hoàn tác và không ghi nhận gì, không cần `repair`. Sửa file rồi deploy lại. Ngoại lệ là câu lệnh không chạy được trong transaction (như `CREATE INDEX CONCURRENTLY`): kiểm tra tay. Không sửa migration đã áp dụng (checksum lệch và các lần deploy sau bị từ chối): thêm file `V<n>__ten.sql` mới.
{{#if goose}}- goose (Gin): trên PostgreSQL mỗi migration chạy trong transaction nên được hoàn tác và không ghi nhận gì vào `goose_db_version`, không cần sửa bảng đó. Sửa file rồi deploy lại. Câu lệnh không chạy được trong transaction (như `CREATE INDEX CONCURRENTLY`) cần `-- +goose NO TRANSACTION` và là ngoại lệ: kiểm tra tay. goose không so nội dung migration đã áp dụng nên không được sửa nó: thêm file `<số>_ten.sql` mới (số kế tiếp, năm chữ số). Migration chỉ đi tới, không có `Down`.
{{/if}}
{{#if authModule}}## Đăng nhập

API ký access token bằng `JWT_SECRET` và không khởi động khi thiếu. Terraform sinh cho mỗi môi trường một giá trị vào secret `<name>/<env>/jwt-secret`; giá trị không nằm trong state và không ai phải gõ.

Khi thêm đăng nhập vào dự án đang chạy, hãy `terraform apply` mọi môi trường **trước** bản phát hành đầu tiên có đăng nhập: `aws-deploy.sh` dừng trước khi đổi bất cứ gì khi task definition của api chưa có `JWT_SECRET`.

- Xoay vòng: tăng `jwt_secret_version` trong `terraform.tfvars`, apply, rồi deploy. Người dùng vẫn giữ đăng nhập: web tự làm mới access token bằng refresh token, vốn không phụ thuộc secret. Muốn đăng xuất tất cả thì xoá thêm các dòng của bảng `refresh_tokens`.
- `auth_registration = "closed"` trong `terraform.tfvars` chặn tạo tài khoản mới (apply rồi deploy). Để trống thì ai cũng đăng ký được.
- Không có domain thì site chạy HTTP: mật khẩu và cookie đi qua mạng không mã hoá. Đặt domain trước khi có người dùng thật.
- Đăng nhập bị giới hạn 10 lần / 15 phút cho mỗi địa chỉ IP và email, đếm trong bộ nhớ của một task api: chạy nhiều task thì giới hạn tính riêng theo từng task.

{{/if}}## Backup và khôi phục

- Mỗi lần deploy chụp snapshot database trước. RDS cũng giữ backup tự động (7 ngày).
- Khôi phục **thay thế dữ liệu**: chỉ làm sau khi xác nhận với chủ sở hữu. Snapshot được khôi phục thành instance **mới** (`aws rds restore-db-instance-from-db-snapshot`), rồi trỏ môi trường sang đó; không khôi phục đè lên instance đang chạy. Instance mới có địa chỉ khác: đổi địa chỉ trong **cả hai** secret `database-url` và `api-database-url` (task `db-role` từ chối hai database khác nhau), rồi deploy, việc này cũng đặt mật khẩu `app_api` hiện hành vào dữ liệu vừa khôi phục. Snapshot chụp trước khi có `app_api` sẽ được tạo tài khoản ở lần deploy đó. Thử với instance tạm trước khi cần, và ghi ngày vào `docs/infra.md`.
- Không chạy `terraform destroy` trên `staging` hay `prod`: database có `deletion_protection` và `prevent_destroy` có chủ ý. Với `dev`, tắt `deletion_protection` trong `terraform.tfvars`, apply, rồi mới destroy.

## Thay đổi hạ tầng

- Luôn đọc `terraform plan`. Đổi module có thể **thay thế** tài nguyên (database, load balancer): tìm `-/+` và `must be replaced`.
- Mật khẩu database không nằm trong state của Terraform (thuộc tính write-only). Đổi mật khẩu `app`: tăng `db_password_version` trong `terraform.tfvars` rồi apply. Đổi mật khẩu `app_api`: tăng `api_db_password_version`, apply, rồi **deploy ngay**: cho tới khi deploy đặt mật khẩu mới, task API khởi động không đăng nhập được, và từ lúc đó tới khi task mới chạy, task cũ không mở được kết nối mới. Nên làm lúc ít người dùng.
- `cc-ai-stack update` ghi lại `infra/terraform/modules` và `bootstrap`, không bao giờ ghi `envs/`. Chạy `terraform plan` sau đó.

## Biến và secret (chỉ ghi tên)

Biến của GitHub Environment: `AWS_REGION`, `AWS_ROLE_ARN`, `ECS_CLUSTER`, `ECR_PREFIX`, `DB_INSTANCE_ID`, `APP_URL`, `DESIRED_COUNT`, `NAME_PREFIX`. Secrets Manager: `<name>/<env>/database-url` và `<name>/<env>/api-database-url` (Terraform tạo), `<name>/<env>/sentry-dsn`{{#if authModule}}, `<name>/<env>/jwt-secret` (Terraform tạo){{/if}}. Không lưu AWS key trong GitHub.
