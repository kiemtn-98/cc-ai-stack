# Plan: backup trên VPS được mã hoá, chạy hằng ngày và chép đi được nhiều nơi (F-03)

- **Trạng thái:** Đã duyệt và đã code (2026-12-27), theo cả ba đề xuất ở mục 8. Chưa merge. Kết quả ở mục 9
- **Ngày tạo:** 2026-12-27
- **Nguồn:** phát hiện F-03 ở [`plan-pilot-a7.md`](plan-pilot-a7.md) mục 8
- **Cỡ task:** **M**, một PR, bắt buộc review độc lập (đụng dữ liệu, xoá bản backup cũ và đường deploy)

## 1. Mục tiêu

Trên `vps-compose`, mất server hoặc lộ nơi lưu backup không làm mất hay lộ dữ liệu.

**Xong khi:**

1. Bản backup rời server ở dạng mã hoá. Server không giữ khoá giải mã.
2. Backup chạy hằng ngày, không phụ thuộc vào deploy. Backup ngừng chạy thì có người biết.
3. Deploy nhiều lần trong ngày không xoá mất bản của các ngày trước.
4. Chép được tới S3 và các kho tương tự, ngoài `rsync`.
5. Server đang chạy nâng cấp mà không phải làm gì vẫn deploy và backup được như cũ.

**Ngoài phạm vi:**

- AWS: RDS đã mã hoá ổ đĩa và có backup tự động 7 ngày.
- Backup file người dùng tải lên (thuộc pack storage).
- Khôi phục tới một thời điểm bất kỳ (WAL archiving).
- Tự xoá bản cũ ở nơi lưu bên ngoài (mục 3.5).

## 2. Hiện trạng

Đọc `cli/assets/stacks/deploy-vps-compose/overlay/` ngày 2026-12-27.

- `scripts/backup.sh` dump database, kiểm dump đọc được, giữ `BACKUP_KEEP` bản (mặc định 7), rồi `rsync` tới `BACKUP_REMOTE` nếu có.
- Chỉ `deploy.sh` gọi script này. Tuần không deploy thì không có backup, và runbook không hướng dẫn hẹn giờ.
- Bản chép ra ngoài không mã hoá.
- `rsync` lỗi thì `backup.sh` lỗi, và deploy dừng trước migration.

**Hai lỗi thấy thêm khi khảo sát:**

- **Quyền file:** script không đặt `umask`. Với umask mặc định, dump có quyền `644`: mọi user trên server đọc được toàn bộ dữ liệu.
- **Xoay vòng:** bản của deploy và bản chạy tay dùng chung một giới hạn. 7 lần deploy trong một ngày là mất hết bản của các ngày trước.

### Đã thử (container tạm, Postgres 17, `age` 1.4.0)

| Thử | Kết quả |
|---|---|
| Quyền của file dump với umask mặc định | `644` |
| 1 bản hôm qua, rồi 7 bản mới, giữ 7 | Bản hôm qua bị xoá |
| Mã hoá bằng khoá công khai, giải mã, `pg_restore --list` | Giống hệt bản gốc, đọc được |
| Sửa một byte, hoặc cắt cụt file đã mã hoá | Giải mã báo lỗi |
| Khoá công khai sai | `age` từ chối ngay |
| `rclone copyto` tới kho dạng thư mục | Được |
| `crontab` của user không phải root (busybox) | Chạy đúng giờ |

**Chưa kiểm:** S3 thật; cron của Debian/Ubuntu; dump cỡ nhiều GB.

## 3. Thiết kế

### 3.1 Mã hoá

- Dùng [`age`](https://github.com/FiloSottile/age) với khoá công khai: biến mới `BACKUP_AGE_RECIPIENT=age1…` trong `.env`. Khoá bí mật do người vận hành tạo trên máy mình và **không bao giờ** đưa lên server.
- Chỉ mã hoá bản **rời server** (`<tên>.dump.age`). Bản trong `backups/` giữ nguyên dạng: database gốc nằm cùng ổ đĩa nên mã hoá thêm không bảo vệ gì, mà `db-role.sh restore` lại phải dùng được ngay khi có sự cố.
- Có `BACKUP_AGE_RECIPIENT` nhưng thiếu `age` hoặc khoá sai: dừng trước khi dump, không chép bản chưa mã hoá.
- Có `BACKUP_REMOTE` mà chưa có khoá: vẫn chép như hiện nay và in cảnh báo (mục 8, câu 1).

### 3.2 Nơi lưu

`BACKUP_REMOTE` nhận hai dạng:

- `user@host:/đường/dẫn/`: `rsync`, như hiện nay.
- `rclone:<remote>:<đường dẫn>`: `rclone copyto`, dùng cho S3, R2, B2, Google Drive… Cấu hình nằm ở `rclone.conf` của user deploy. Đích không có dấu `:` sau tên remote và không bắt đầu bằng `/` bị từ chối trước khi dump, vì `rclone` sẽ coi đó là thư mục trên chính server.

### 3.3 Hẹn giờ

- `backup.sh daily`: như backup thường nhưng ghi ra `<timestamp>.daily.dump` và có giới hạn riêng `BACKUP_KEEP_DAILY` (mặc định 14). `BACKUP_KEEP` chỉ còn đếm bản của deploy và bản chạy tay. Hai loại không xoá lẫn nhau.
- `scripts/backup-cron.sh install | remove | status`: thêm hoặc gỡ một dòng trong crontab của user deploy, trong khối có đánh dấu. Không đụng dòng khác, chạy lại không nhân đôi. Mặc định 02:30 giờ server, đổi được bằng tham số.
- **Người vận hành tự chạy lệnh này một lần.** `deploy.sh` không tự sửa crontab.
- `daily` dùng chung khoá `.deploy/lock` và chờ tối đa 30 phút, để không dump giữa lúc migration. Khoá được nhả ngay sau khi dump, để việc chép chậm hoặc treo không chặn deploy, rollback hay khôi phục (sửa theo review). Deploy gặp lúc đang backup thì dừng như hiện nay, với câu báo nêu cả khả năng này.

### 3.4 Biết khi backup ngừng chạy

- `daily` thành công thì ghi thời điểm vào `.deploy/last-daily`. `deploy.sh` cảnh báo, không dừng, khi bản gần nhất quá 26 giờ, hoặc khi server không phải `dev` mà chưa từng có bản `daily`.
- Biến tuỳ chọn `BACKUP_PING_URL`: gọi `curl` sau khi `daily` xong hết, gồm cả bước chép ra ngoài. Dùng với dịch vụ kiểu healthchecks.io: không nhận được tín hiệu thì họ báo. Để trống thì không gọi đi đâu.
- Log của cron ghi vào `.deploy/backup.log`, chỉ giữ lần chạy gần nhất.

### 3.5 Quyền file và bản cũ

- `umask 077` trong `backup.sh`; `backups/` thành `700`, các dump đang có thành `600`.
- Không tự xoá ở nơi lưu bên ngoài. Server bị chiếm mà có quyền xoá thì backup mất theo. Runbook hướng dẫn dùng lifecycle của bucket và khoá chỉ có quyền ghi.

### 3.6 Khôi phục từ bản mã hoá

Làm trên máy giữ khoá, rồi mới chép lên server:

1. `age -d -i backup-key.txt <file>.dump.age > <file>.dump`
2. Chép vào `backups/` trên server, rồi `bash scripts/db-role.sh restore backups/<file>.dump` như hiện nay.

Runbook ghi rõ: **mất khoá bí mật là mất mọi bản bên ngoài**, nên giữ ở hai nơi và diễn tập khôi phục một lần trước khi tin vào nó.

### 3.7 Phương án đã loại

| Phương án | Lý do loại |
|---|---|
| `restic` | Có sẵn mã hoá, xoay vòng và nhiều kho, nhưng mật khẩu phải nằm trên server, đổi cách khôi phục, và dump đã nén nên gần như không lợi gì từ chống trùng |
| `openssl enc` | Không phát hiện được file bị sửa; khoá đối xứng phải nằm trên server |
| `gpg` | Làm được, nhưng quản lý keyring và mức tin cậy dễ sai khi chạy bằng cron |
| systemd timer | User deploy cần quyền root hoặc bật linger |
| GitHub Actions `schedule` | Backup phụ thuộc GitHub; `prod` có thể không có khoá SSH ở đó |
| Thêm container backup vào compose | Thêm một dịch vụ luôn chạy, giữ mật khẩu database |

## 4. Server đang chạy

1. `cc-ai-stack update`, merge. Không làm gì thêm thì deploy và backup vẫn chạy như cũ, có thêm cảnh báo.
2. Cài `age` (và `rclone` nếu dùng) trên server, tạo khoá trên máy mình, thêm `BACKUP_AGE_RECIPIENT` vào `.env`.
3. `bash scripts/backup-cron.sh install`, rồi `bash scripts/backup.sh daily` để thử ngay.
4. Giải mã thử một bản. Các bản cũ chưa mã hoá ở nơi lưu bên ngoài phải tự xoá.

Ai đã tự đặt cron gọi `backup.sh` thì vẫn chạy được; nên đổi sang `daily` để không bị bản của deploy đẩy đi.

## 5. Các bước

1. Viết test trước (mục 6), thấy fail đúng lý do.
2. `backup.sh`, `backup-cron.sh`, `lib.sh`, `deploy.sh`, `.env.prod.example`.
3. `ci/fake-vps/Dockerfile` thêm `age`, `rclone`, `busybox-suid`; thêm case vào `ci/deploy-e2e.sh`.
4. Tài liệu: `runbook-deploy.md` (en, vi), skill `infra` (`vps-compose.md`), `infra-reviewer` (bản rời server phải mã hoá, có lịch chạy).
5. Snapshot, CHANGELOG, `plan-pilot-a7.md`, `remaining-work.md`.
6. Review độc lập, rồi mở PR khi bạn yêu cầu.

## 6. Ma trận test

| ID | Case | Kiểm bằng | Mức |
|---|---|---|---|
| BK-01 | Bản rời server là `.age`, giải mã ra đúng dump, khôi phục được | `deploy-e2e` | P0 |
| BK-02 | Có khoá công khai nhưng thiếu `age` hoặc khoá sai: dừng, không chép gì ra ngoài | Unit | P0 |
| BK-03 | Không đặt biến mới nào: backup và `rsync` như cũ, có cảnh báo khi chép bản chưa mã hoá | Unit | P0 |
| BK-04 | Nhiều bản deploy không xoá bản `daily`, và ngược lại; mỗi loại giữ đúng số bản | Unit | P0 |
| BK-05 | Dump mới có quyền `600`, thư mục `700`, dump cũ được siết lại | Unit | P0 |
| BK-06 | `rclone:` gọi `rclone copyto` đúng đích; dạng cũ vẫn gọi `rsync` | Unit, `deploy-e2e` (kho dạng thư mục) | P0 |
| BK-07 | `backup-cron.sh install` hai lần chỉ có một dòng; `remove` giữ nguyên dòng khác | Unit | P0 |
| BK-08 | Dòng cron chạy được bằng `PATH` tối thiểu, đường dẫn có dấu cách | Unit | P1 |
| BK-09 | `daily` chờ khi deploy đang giữ khoá; hết giờ thì lỗi rõ ràng | Unit | P1 |
| BK-10 | Chép ra ngoài lỗi: exit khác 0, giữ bản trên server, không gọi ping, không ghi `last-daily` | Unit | P0 |
| BK-11 | Deploy cảnh báo khi bản `daily` quá cũ hoặc chưa có, và vẫn chạy tiếp | Unit | P1 |
| BK-12 | File `.age` tạm bị dọn cả khi lỗi | Unit | P1 |
| BK-13 | Nâng cấp server của bản đã phát hành mà không sửa `.env`: deploy và backup chạy | `deploy-upgrade-e2e` | P0 |
| BK-14 | Cron Ubuntu thật và một bucket S3 thật | Làm tay, gộp với diễn tập khôi phục của pilot | P1 |

Không có giao diện, nên không có gì để test bằng Claude in Chrome và Playwright.

## 7. Rủi ro

| Rủi ro | Cách giảm |
|---|---|
| Mất khoá bí mật | Runbook yêu cầu giữ hai nơi và giải mã thử ngay lúc cài |
| Tốn thêm ổ đĩa: tới 21 bản thay vì 7 | Nêu trong CHANGELOG; `BACKUP_KEEP_DAILY` chỉnh được; chỉ có khi bật `daily` |
| Dump chưa xoay vòng kịp làm đầy ổ đĩa | Như hiện nay; lỗi ghi file thì script dừng và không xoá bản cũ |
| Người vận hành quên bật cron | Cảnh báo ở mỗi lần deploy |
| Siết quyền làm hỏng công cụ khác đang đọc `backups/` bằng user khác | Ghi trong CHANGELOG |

**Quay lại:** revert `scripts/`, chạy `backup-cron.sh remove` trước đó. Các bản đã tạo vẫn dùng được.

## 8. Việc cần bạn quyết định

1. **Có `BACKUP_REMOTE` mà chưa có khoá mã hoá:** cảnh báo rồi vẫn chép (đề xuất), hay dừng? Dừng thì an toàn hơn, nhưng deploy của server đang chạy sẽ hỏng ngay sau khi nâng cấp.
2. **Có làm `rclone` trong PR này không?** Đề xuất có: phần thêm nhỏ, và F-03 nêu đích danh việc chỉ có `rsync`.
3. **Có làm `BACKUP_PING_URL` không?** Đề xuất có: cảnh báo lúc deploy không giúp gì cho tuần không deploy, đúng lúc cần nhất.

## 9. Kết quả triển khai (2026-12-27)

### Đã làm

- `backup.sh`: mã hoá bản rời server bằng `age`, đích `rsync` hoặc `rclone:`, chế độ `daily` với giới hạn giữ riêng, `umask 077`, ping.
- `backup-cron.sh` (mới): `install`, `remove`, `status`.
- `lib.sh`, `deploy.sh`: cảnh báo khi backup hằng ngày ngừng. `rollback.sh`, `db-role.sh`: câu báo khoá nêu cả backup hằng ngày.
- `.env.prod.example`, runbook (en, vi), skill `infra`, agent `infra-reviewer`, CHANGELOG.
- `ci/fake-vps/Dockerfile`, `ci/deploy-e2e.sh`, `ci/deploy-upgrade-e2e.sh`, `cli/test/unit/vps-backup.test.ts` (mới).

### Kiểm thử

| Kiểm | Kết quả |
|---|---|
| Toàn bộ `pnpm test` | CLI 1836/1836, hook 328/328, release 36/36 pass |
| Coverage CLI | statements 96,82 %, branches 92,09 %, functions 98,63 %, lines 98,24 %. Đo mã TypeScript của CLI, **không** đo các script bash |
| Test riêng của backup và deploy pack | 125/125 pass |
| `typecheck`, `lint`, `validate.sh` | pass (`validate.sh` bỏ qua gitleaks vì máy chưa cài) |
| `shellcheck` 0.11.0 trên project `nest-next-pg` sinh ra và `ci/` | sạch |
| `ci/deploy-e2e.sh` với script cuối cùng (`nest-next-pg`, `age`, `rclone`, `cron` thật) | pass |
| `ci/deploy-upgrade-e2e.sh` (từ bản phát hành `0.14.2`) | pass |
| Claude in Chrome, Playwright | Không áp dụng: không có giao diện |

Snapshot đã cập nhật, gồm cả hash runbook của `vps-compose` ở `pipeline-envs.test.ts` (`deploy.yml` không đổi).

### Review độc lập

Kết luận "sửa rồi merge", 9 phát hiện:

- Đã sửa: snapshot; khoá giữ trong lúc chép; `rclone` thiếu tên remote; `BACKUP_REMOTE` có dấu nháy; câu báo khoá của `db-role.sh`; chữ sai trong runbook tiếng Anh; test thiếu `age` phụ thuộc máy chạy; file plan này.
- Sửa khác đề xuất: thiếu `rclone` hoặc `rsync` không bị chặn trước khi dump, để server vẫn có bản dump tại chỗ. Chỉ sửa lại comment cho đúng.

### Lưu ý khi vận hành

- Không đặt gì thêm thì server vẫn deploy như cũ. Muốn có backup hằng ngày phải tự chạy `bash scripts/backup-cron.sh install`.
- Biến mới trong `.env`: `BACKUP_KEEP_DAILY`, `BACKUP_AGE_RECIPIENT`, `BACKUP_PING_URL`. Cần cài `age` (và `rclone` nếu dùng).
- Dump cũ trong `backups/` bị siết về `600` ở lần chạy đầu.
- **Chưa kiểm:** cron của Debian/Ubuntu, S3 thật, khoá chỉ có quyền ghi, dump nhiều GB (BK-14).
