# Runbook deploy: {{name}}

Sinh cho `infra.target: vps-compose`. Môi trường, secret và người duyệt của dự án nằm ở `docs/infra.md`; phần chung trong `docs/runbook.md` vẫn áp dụng.

Chỉ có một đường deploy: `scripts/deploy.sh` chạy **trên server**. GitHub Actions (`.github/workflows/deploy.yml`) gọi nó qua ssh; làm tay thì chạy cùng script đó. Yêu cầu trên server: Ubuntu LTS, Docker >= 24 có compose plugin, `curl`, `flock`, x86_64. Mở cổng 80 và 443 (TCP, và 443 UDP) trên firewall của máy và của nhà cung cấp cloud; nếu không, khi có `DOMAIN` sẽ không cấp được chứng chỉ.

{{#if prodPipeline}}## Ai deploy được `prod` từ GitHub

Repo private không có đủ lớp bảo vệ ở mọi gói GitHub (repo public thì có đủ):

| Repo private, gói | Environment cùng secret, variable riêng | Required reviewers |
|---|---|---|
| Free | không | không |
| Pro, Team | có | không |
| Enterprise | có | có |

Vì vậy `prod` **không** được deploy từ GitHub, trừ khi repository variable `PROD_DEPLOY` bằng `github` (Settings, Secrets and variables, Actions, Variables; hoặc `gh variable set PROD_DEPLOY --body github`). Chỉ đặt khi environment `prod` có required reviewer bảo vệ. Chưa đặt thì tag `v*` kết thúc kèm cảnh báo còn chạy tay `prod` sẽ fail; hãy deploy `prod` bằng tay. Đừng bao giờ đặt khoá `prod` vào repository secret: run nào cũng đọc được và không ai duyệt.

{{/if}}## Lần đầu (một lần cho mỗi server)

1. Tạo user deploy, thêm vào nhóm `docker` (gần như quyền root: chỉ dùng khoá riêng cho server này) và thêm public key ssh.
2. Tạo thư mục (`DEPLOY_PATH`) và `.env` từ `.env.prod.example`. Đặt `POSTGRES_PASSWORD`, `API_DB_PASSWORD` (một mật khẩu khác, xem "Tài khoản database") và `DEPLOY_ENV` (`DEPLOY_ENV=dev` trên server dev{{#if prodByHand}}, `DEPLOY_ENV=prod` trên server prod{{/if}}): script từ chối mọi môi trường khác. Để `DOMAIN` trống tới khi DNS đã trỏ về server, rồi mới điền. Khi đã chạy HTTPS, trang yêu cầu trình duyệt chỉ dùng HTTPS trong một năm (HSTS): để trống `DOMAIN` trở lại sẽ chặn những người đã từng vào.
3. Nếu image private: `docker login ghcr.io` trên server bằng token có quyền `read:packages`.
4. Trên GitHub, cho từng environment được deploy từ GitHub (gói không có environment thì chỉ `dev` làm được: dùng repository secret và variable): secret `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS` (`ssh-keyscan -t ed25519 <host>`; thêm `-p <cổng>` khi ssh không dùng cổng 22), variable `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH`, tuỳ chọn `DEPLOY_PORT`.{{#if prodPipeline}} Muốn deploy `prod` từ GitHub thì bật **required reviewers**, rồi đặt `PROD_DEPLOY` (mục trên).{{/if}}

Mỗi môi trường cần server riêng: reverse proxy chiếm cổng 80/443 nên một server chỉ chạy một stack. Docker Compose đặt tên project, container và volume database theo **thư mục cuối** của `DEPLOY_PATH`. Hai app hoặc môi trường từng dùng chung server phải khác nhau ở thư mục đó (`/srv/app-dev` và `/srv/app-prod`, không phải `/srv/dev/app` và `/srv/prod/app`), nếu không sẽ dùng chung một database. Đừng đổi tên thư mục về sau: app sẽ khởi động với database rỗng.

## Tài khoản database

| Tài khoản | Dùng cho | Được làm |
|---|---|---|
| `app` | migration, `backup.sh`, khôi phục, `psql` tay | mọi thứ: đây là chủ dữ liệu |
| `app_api` | API | đọc, thêm, sửa, xoá dòng; không gì khác |

`scripts/db-role.sh` tạo `app_api` trong lúc deploy. `API_DB_PASSWORD` trong `.env` là mật khẩu của nó: chỉ gồm chữ, số và `. _ ~ -`, khác `POSTGRES_PASSWORD` (`openssl rand -hex 24`).

- API không đổi được cấu trúc: không `CREATE`, `ALTER`, `DROP`, `TRUNCATE`, không refresh materialized view. Làm những việc đó trong migration. Bảng mới không cần cấp quyền.
- Bảng API chỉ được thêm vào: `REVOKE UPDATE, DELETE ON <bảng> FROM app_api` trong migration của bảng đó. Máy dev và CI không có tài khoản này, nên phải kiểm trước: `DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_api') THEN REVOKE UPDATE, DELETE ON <bảng> FROM app_api; END IF; END $$;`
- Đổi mật khẩu: sửa `.env` rồi deploy. Deploy có migration lỗi thì mật khẩu cũ vẫn giữ nguyên.

**Server đã deploy từ trước khi có `app_api`:** merge các file của `cc-ai-stack update` (`docker-compose.prod.yml`, `scripts/` gồm cả `db-role.sh` mới, `.env.prod.example`: phải lấy cùng nhau), thêm `API_DB_PASSWORD` vào `.env` trên server, rồi deploy như thường. Dữ liệu giữ nguyên. Thiếu biến thì deploy dừng trước khi thay đổi gì.

Dự án đã tự tạo `app_api` từ trước vẫn giữ quyền đang có: script chỉ đặt đăng nhập, mật khẩu và quyền mặc định cho bảng mới. Script cũng bỏ quyền superuser và các quyền tương tự khỏi tài khoản đó.

## Deploy

- Tự động: push lên `main` {{#if devPipeline}}deploy `dev`{{/if}}{{#if noDevPipeline}}không deploy gì (`dev` không deploy từ GitHub){{/if}}{{#if prodPipeline}}; tag `v*` deploy `prod` sau khi được duyệt, chỉ khi `PROD_DEPLOY=github`{{/if}}.
{{#if prodOnlyByHand}}- `prod` của dự án này chỉ deploy bằng tay (xem "`prod` bằng tay"): tag `v*` không deploy gì và Actions không có lựa chọn `prod`. Đừng đặt khoá hay host của nó lên GitHub. Nếu trước đây từng deploy nó từ GitHub, hãy xoá secret và variable của nó ở đó: chạy trên commit cũ thì vẫn dùng workflow của commit đó.
{{/if}}- Chạy tay: Actions, `deploy`, "Run workflow", chọn môi trường.
- Làm tay trên server: `cd <DEPLOY_PATH> && IMAGE_PREFIX=ghcr.io/<owner>/<repo> bash scripts/deploy.sh <env> <image-tag>`.

{{#if prodByHand}}### `prod` bằng tay

Từ máy của bạn, có khoá ssh của server `prod`, đứng ở commit đã chạy ổn trên `dev`:

```
git checkout <commit>
tar -c docker-compose.prod.yml Caddyfile .env.prod.example scripts | ssh <user>@<prod-host> 'mkdir -p <DEPLOY_PATH> && tar -x -C <DEPLOY_PATH>'
ssh <user>@<prod-host> 'cd <DEPLOY_PATH> && IMAGE_PREFIX=ghcr.io/<owner>/<repo> bash scripts/deploy.sh prod <image-tag>'
```

`<image-tag>` là `git rev-parse --short=12 HEAD`. {{#if devPipeline}}Run `dev` của commit đó đã đẩy image.{{/if}}{{#if noDevPipeline}}Run trên GitHub của commit đó đã đẩy image.{{/if}} Nếu chưa có run nào (project không có `dev`), build và push trước, sau khi đăng nhập `ghcr.io` với quyền `write:packages`: `docker build -f apps/api/Dockerfile -t ghcr.io/<owner>/<repo>-api:<image-tag> .` rồi `docker push`, làm tương tự với `apps/web/Dockerfile` cho `-web` (thêm các `--build-arg` mà `deploy.yml` truyền).

{{/if}}Script khoá chống chạy song song, pull image, tạo và kiểm tra bản dump database (`backups/`), chạy migration, khởi động container mới, rồi kiểm tra `/api/health` qua proxy. Lỗi trước migration thì chưa có gì thay đổi; lỗi sau migration thì script báo rõ.

## Kiểm tra sau deploy

- `docker compose -f docker-compose.prod.yml ps` cho thấy mọi service healthy.
- `curl -fsS http(s)://<host>/api/health` trả `ok`; mở trang chủ.
- `cat .deploy/current` đúng tag định deploy.
- Log: `docker compose -f docker-compose.prod.yml logs --tail 100 api`.

## Rollback

`bash scripts/rollback.sh` quay về image trong `.deploy/previous`. **Script không đụng tới dữ liệu** (chỉ bảo đảm tài khoản của API đăng nhập được). Nếu migration gần nhất không tương thích với image cũ thì phải khôi phục cả dữ liệu (mục sau), và cần bàn với nhóm trước.

## Khi migration lỗi

Deploy dừng trước khi container mới được chạy, nên bản cũ vẫn phục vụ. Đọc lỗi trong log deploy.

- Prisma (NestJS): mọi lần deploy sau đều bị từ chối (lỗi `P3009`) cho tới khi xử lý. Hoàn tác bằng tay những gì migration đã đổi, rồi chạy lệnh này trong thư mục deploy trên server (`.deploy/env` cho biết image đang chạy):
  `(set -a; . .deploy/env; docker compose -f docker-compose.prod.yml run --rm migrate node_modules/.bin/prisma migrate resolve --rolled-back <tên-migration>)`
  Nếu lỗi ở ngay lần deploy đầu tiên thì chưa có `.deploy/env`: chạy `export IMAGE_PREFIX=ghcr.io/<owner>/<repo> IMAGE_TAG=<tag>` trước và bỏ `. .deploy/env;`.
- Alembic (FastAPI): migration chạy trong một transaction nên được hoàn tác. Sửa rồi deploy lại. Ngoại lệ là câu lệnh không chạy được trong transaction (ví dụ `CREATE INDEX CONCURRENTLY`): phải kiểm bằng tay.
- Flyway (Spring Boot): trên PostgreSQL migration chạy trong transaction nên được hoàn tác và không ghi nhận gì, không cần `repair`. Sửa file rồi deploy lại. Ngoại lệ là câu lệnh không chạy được trong transaction (như `CREATE INDEX CONCURRENTLY`): kiểm tra tay. Không sửa migration đã áp dụng (checksum lệch và các lần deploy sau bị từ chối): thêm file `V<n>__ten.sql` mới.
{{#if goose}}- goose (Gin): trên PostgreSQL mỗi migration chạy trong transaction nên được hoàn tác và không ghi nhận gì vào `goose_db_version`, không cần sửa bảng đó. Sửa file rồi deploy lại. Câu lệnh không chạy được trong transaction (như `CREATE INDEX CONCURRENTLY`) cần `-- +goose NO TRANSACTION` và là ngoại lệ: kiểm tra tay. goose không so nội dung migration đã áp dụng nên không được sửa nó: thêm file `<số>_ten.sql` mới (số kế tiếp, năm chữ số). Migration chỉ đi tới, không có `Down`.
{{/if}}
{{#if storageModule}}## Tệp người dùng tải lên

Tệp nằm trên volume `files-data` của server, **không có trong bản dump database**. Xoá volume là mất toàn bộ tệp.

- Bản sao lưu hằng ngày (mục dưới) cũng chép mỗi tệp mới **một lần** sang `BACKUP_REMOTE`, vào thư mục `files/`, mã hoá bằng `BACKUP_AGE_RECIPIENT`. **Không đặt `BACKUP_REMOTE` thì tệp không được sao lưu.** Chạy tay: `bash scripts/backup-files.sh`. Cần container `api` còn tồn tại.
- Không có gì bị xoá ở đích, nên tệp đã xoá trong app vẫn còn đó. Muốn xoá hẳn (ví dụ có yêu cầu về dữ liệu cá nhân): lấy `key` trong bảng `files` trước khi xoá, rồi tự xoá `files/<key>.age` ở đích.
- `.deploy/files-copied` ghi những gì đã chép. Nếu đích bị mất dữ liệu thì xoá file này: lần chạy sau chép lại tất cả.
- Lần chạy nào cũng báo `cannot read the file <key>` cho cùng một tệp nghĩa là còn dòng mà mất nội dung (khôi phục một bản dump cũ có thể gây ra): xoá tệp đó trong app, hoặc xoá dòng của nó trong bảng `files`.
- Khôi phục: database trước (xem mục dưới), rồi tải `files/` về máy của bạn, giải mã ở đó (`for f in *.age; do age -d -i backup-key.txt -o "${f%.age}" "$f" && rm "$f"; done`), chép thư mục lên server và chạy `bash scripts/restore-files.sh <thư mục>`. Xong thì xoá thư mục đó.

- Giới hạn: `FILES_MAX_BYTES` (một tệp, để trống là 10 MB) và `FILES_QUOTA_BYTES` (một tài khoản, để trống là 500 MB) trong `.env`.
- Dọn tệp thừa do tải lên dở dang hoặc xoá lỗi: `docker compose -f docker-compose.prod.yml exec api {{filesClean}} --dry-run`, sau đó chạy lại không có `--dry-run`.

{{/if}}{{#if authModule}}## Đăng nhập

API ký access token bằng `JWT_SECRET` và không khởi động khi thiếu; `deploy.sh` dừng trước khi đổi bất cứ gì nếu `.env` thiếu biến này, giá trị ngắn hơn 32 ký tự hoặc là giá trị phát triển trong `.env.example`.

- Mỗi server một giá trị riêng: `openssl rand -hex 32`, ghi `JWT_SECRET=<giá trị>` vào `.env`.
- Đổi secret: sửa `.env` rồi deploy. Người dùng vẫn giữ đăng nhập: web tự làm mới access token (sống 15 phút) bằng refresh token, vốn không phụ thuộc secret.
- Muốn đăng xuất tất cả, ví dụ sau khi lộ secret: đổi secret rồi chạy `docker compose -f docker-compose.prod.yml exec -T db psql -U app -d app -c 'DELETE FROM refresh_tokens'`.
- `AUTH_REGISTRATION=closed` trong `.env` chặn tạo tài khoản mới. Để trống thì ai cũng đăng ký được; nếu app không công khai, hãy đóng sau khi đã tạo đủ tài khoản.
- `DOMAIN` để trống thì site chạy HTTP: mật khẩu và cookie đi qua mạng không mã hoá. Đặt domain trước khi có người dùng thật.
- Đăng nhập bị giới hạn 10 lần / 15 phút cho mỗi địa chỉ IP và email, đếm trong bộ nhớ của một tiến trình API: không chia sẻ giữa nhiều instance và đếm lại từ đầu sau khi khởi động lại. Địa chỉ IP là địa chỉ Caddy ghi: luôn để một proxy đặt `X-Forwarded-For` đứng trước API, nếu không giới hạn này bị né được.

{{/if}}## Backup và khôi phục

- Mỗi lần deploy tạo `backups/<timestamp>.dump` và kiểm tra bản dump đọc được; giữ `BACKUP_KEEP` bản loại này. Chạy `bash scripts/backup.sh` bất cứ lúc nào. Chỉ user deploy đọc được các dump. Backup lúc deploy chưa đủ: hãy bật backup hằng ngày và chép ra ngoài server theo mục dưới.
- Khôi phục sẽ **thay dữ liệu**; chỉ làm sau khi chủ dự án xác nhận:
  `bash scripts/db-role.sh restore backups/<file>.dump`
  Script khôi phục bằng `app`, trong một transaction, và giữ quyền của `app_api` đúng như trong dump. Đừng dùng `pg_restore` trực tiếp: nó trả lại cho `app_api` những quyền migration đã thu hồi. Dump tạo trước khi có `app_api` được cấp quyền như bình thường.
- Bảng được thêm sau thời điểm dump không bị xoá. Hãy xoá chúng trước (`DROP TABLE` bằng `app`, sau khi chạy `bash scripts/backup.sh`): bảng tham chiếu tới bảng được khôi phục sẽ chặn việc khôi phục (khi đó không có gì thay đổi), bảng còn lại làm migration tạo ra nó lỗi ở lần deploy sau.
- Trên server mới: chép các file deploy lên ({{#if prodByHand}}xem "`prod` bằng tay"{{/if}}{{#if noProd}}`tar -c docker-compose.prod.yml Caddyfile .env.prod.example scripts | ssh <user>@<host> 'mkdir -p <DEPLOY_PATH> && tar -x -C <DEPLOY_PATH>'`{{/if}}), tạo `.env`, chạy `docker compose -f docker-compose.prod.yml up -d --wait db`, khôi phục như trên, rồi deploy (deploy cho `app_api` đăng nhập). Bật lại backup hằng ngày (xem dưới).
- Không bao giờ chạy `docker compose down -v`, `docker volume rm`, `docker volume prune` trên server: chúng xoá database.
- Hãy thử khôi phục vào database tạm trước khi cần đến, rồi ghi ngày thử vào `docs/infra.md`. `db-role.sh restore` luôn thay dữ liệu thật, nên ở đây dùng thẳng `pg_restore`:
  `docker compose -f docker-compose.prod.yml exec -T db createdb -U app scratch`
  `docker compose -f docker-compose.prod.yml exec -T db pg_restore -U app -d scratch --exit-on-error < backups/<file>.dump`
  Xong thì `docker compose -f docker-compose.prod.yml exec -T db dropdb -U app scratch`.

### Backup hằng ngày và bản chép ra ngoài server

Làm một lần trên mỗi server:

1. Trên **máy của bạn**, tạo cặp khoá: `age-keygen -o backup-key.txt`. Lệnh in ra khoá công khai (`age1…`). Giữ `backup-key.txt` ở hai nơi, ví dụ trình quản lý mật khẩu và một ổ offline, và không bao giờ chép lên server. **Mất file này thì mọi bản bên ngoài đều vô dụng.**
2. Trên server: `sudo apt install age` (thêm `rclone` nếu dùng S3, R2, B2…, rồi `rclone config` bằng user deploy). Trong `.env` đặt `BACKUP_AGE_RECIPIENT=age1…` và `BACKUP_REMOTE`, dạng `user@host:/srv/backups/app/` (rsync) hoặc `rclone:<remote>:<bucket>/<đường dẫn>`.
3. Bằng user deploy: `bash scripts/backup-cron.sh install` (hằng ngày lúc 02:30 giờ server; `install 23:00` nếu muốn giờ khác), rồi `bash scripts/backup.sh daily` để thử ngay. `bash scripts/backup-cron.sh status` cho xem lịch và lần chạy gần nhất.
4. Chứng minh là lấy lại được dữ liệu: tải một file `.dump.age` về máy, chạy `age -d -i backup-key.txt <file>.dump.age > <file>.dump`, khôi phục vào database tạm (xem trên) và ghi ngày thử vào `docs/infra.md`.

- Chỉ bản rời server được mã hoá. Có nơi lưu mà chưa đặt `BACKUP_AGE_RECIPIENT` thì dump được chép nguyên dạng, kèm cảnh báo. Các bản chép trước khi đặt khoá vẫn chưa mã hoá ở nơi lưu: hãy xoá chúng ở đó.
- Bản hằng ngày là `backups/<timestamp>.daily.dump`; giữ `BACKUP_KEEP_DAILY` bản (14), tính riêng với bản của deploy. Ổ đĩa chứa tối đa `BACKUP_KEEP` + `BACKUP_KEEP_DAILY` bản.
- `deploy.sh` cảnh báo khi bản hằng ngày gần nhất quá 26 giờ, hoặc khi server không phải `dev` chưa từng có. Tuần không deploy thì không ai báo cho bạn: đặt `BACKUP_PING_URL` là URL của một check ở healthchecks.io hay dịch vụ tương tự, họ sẽ báo khi không nhận được tín hiệu.
- Script không bao giờ xoá gì ở nơi lưu bên ngoài. Hãy đặt quy tắc lưu giữ (lifecycle) ở đó{{#if storageModule}} **chỉ cho các bản dump, không cho `files/`**: mỗi tệp chỉ được chép một lần, quy tắc làm hết hạn sẽ làm mất tệp mà không có cảnh báo{{/if}}, và nếu được, cấp cho server khoá chỉ có quyền ghi, để người chiếm được server không xoá được backup. Sau khi siết quyền, chạy lại `bash scripts/backup.sh daily`: một số kho còn đòi quyền xem file (với rclone và S3, xem `no_check_bucket`).
- Nếu bạn đã tự đặt cron gọi `backup.sh`, hãy thay bằng cron này: bản của lần chạy thường bị tính chung với bản của deploy.
- Khôi phục từ bản chép: giải mã trên máy bạn, chép file `.dump` vào `backups/` trên server, rồi `bash scripts/db-role.sh restore backups/<file>.dump`.

## Biến môi trường và secret (chỉ ghi tên)

`POSTGRES_PASSWORD`, `API_DB_PASSWORD`, `DOMAIN`, `SENTRY_DSN`, `BACKUP_KEEP`, `BACKUP_KEEP_DAILY`, `BACKUP_REMOTE`, `BACKUP_AGE_RECIPIENT`, `BACKUP_PING_URL` trong `.env` trên server; `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS` là secret của GitHub Environment.

Nếu dùng Sentry, DSN phía trình duyệt (`NEXT_PUBLIC_SENTRY_DSN` hoặc `VITE_SENTRY_DSN`) là **repository** variable trên GitHub: nó được nhúng vào image web lúc build.
