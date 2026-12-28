# Hướng dẫn đóng pilot A7 và gắn `v1.0`

- **Ngày tạo:** 2026-12-28
- **Plan:** [`plan-pilot-a7.md`](plan-pilot-a7.md) (tiêu chí ở mục 5), [`remaining-work.md`](remaining-work.md) #4, #13
- **Áp dụng:** dự án `vps-compose` đã deploy `dev` bằng `deploy.yml`

Repo này public: **không điền tên, domain, IP, đường dẫn thật của pilot vào file này.** Kết quả chi tiết ghi ở `docs/pilot-a7-log.md` của dự án pilot.

Còn thiếu: tiêu chí **7** (rollback, khôi phục thử), **8** (không mất dữ liệu, không lộ secret), và xác nhận cho **4**, **5**.

## Trước khi bắt đầu

- **Không `update` pilot lên bản mới trong lúc đóng A7.** Pilot đã tự tách tài khoản database, `0.15.0` cũng đổi phần này, nên `update` sẽ đụng compose và script deploy. Làm sau.
- **Không merge vào nhánh được deploy tự động** trong lúc diễn tập.
- **Không chạy** `docker compose down -v`, `docker volume rm`, `docker volume prune`, `docker system prune`.
- SSH vào server `dev` bằng user sở hữu thư mục deploy (user chạy runner), dùng `bash`.

## Bước 0. Chuẩn bị shell và ghi mốc

Thay hai chỗ `DIEN-...`. Giữ nguyên một phiên SSH cho bước 1 đến 3; nếu mất phiên thì chạy lại khối này, trừ hai lệnh ghi mốc ở cuối.

```bash
cd /DIEN-THU-MUC-DEPLOY
URL=https://DIEN-DOMAIN
C() { ( set -a; . .deploy/env; set +a; docker compose -f docker-compose.prod.yml "$@" ); }
rows() {  # row count of every table in database $1
  C exec -T db psql -U app -d "$1" -At -F' ' -v ON_ERROR_STOP=1 <<'SQL'
select format('select %L, count(*) from public.%I', tablename, tablename)
from pg_tables where schemaname = 'public' order by tablename \gexec
SQL
}
C ps
```

Ghi mốc (chỉ một lần):

```bash
rows app > ~/a7-truoc.txt
docker volume ls -q --filter label=com.docker.compose.project="$(basename "$PWD")" \
  | xargs docker volume inspect -f '{{.Name}} {{.CreatedAt}}' | tee ~/a7-volumes.txt
```

Kiểm quyền file. Bản `0.14.x` để file dump cho mọi user của server đọc được:

```bash
stat -c '%a %n' .env backups backups/*.dump
chmod 600 .env; chmod 700 backups
```

- [ ] Mọi service trong `C ps` healthy
- [ ] `~/a7-truoc.txt` có số dòng, `CreatedAt` của volume database là từ lần deploy đầu
- [ ] `.env` là `600`, `backups` là `700`

## Bước 1. Rollback

Nên làm ngay sau một lần deploy **không có migration** (ví dụ chỉ đổi giao diện).

Trên server:

```bash
cat .deploy/current .deploy/previous     # phải là hai tag khác nhau
docker images | grep -E -- '-(api|web) ' # phải còn image của cả hai tag
```

Trên **máy dev**, trong repo pilot (script rollback không đụng database):

```bash
git fetch
git diff --stat <previous> <current> -- '*migrations*'
```

Kết quả rỗng là an toàn. Nếu có migration xoá hoặc đổi cột thì **dừng**, đợi lần deploy khác.

Trên server:

```bash
bash scripts/rollback.sh
cat .deploy/current                       # phải là tag cũ
curl -fsS "$URL/api/health"
```

Mở web, đăng nhập, xem một màn có dữ liệu. Sau đó vào tab Actions, **Re-run** lần deploy mới nhất:

```bash
cat .deploy/current                       # đã về tag mới
curl -fsS "$URL/api/health"
```

Nếu `rollback.sh` lỗi giữa chừng: giữ lại log, rồi Re-run lần deploy mới nhất để về bản hiện tại.

- [ ] Rollback xong, `/api/health` trả `ok`, app dùng được
- [ ] Deploy lại bản mới thành công

## Bước 2. Khôi phục thử

Chỉ đụng database tạm `restore_test`.

```bash
rows app > ~/a7-app.txt
bash scripts/backup.sh
f=$(ls -1t backups/*.dump | head -1); echo "$f"
C exec -T db createdb -U app restore_test
C exec -T db pg_restore -U app -d restore_test --exit-on-error < "$f"
test -s ~/a7-app.txt && rows restore_test | diff ~/a7-app.txt - && echo KHOP
```

**Luôn chạy lệnh này, kể cả khi bước trên lỗi**, vì database tạm chứa dữ liệu thật:

```bash
C exec -T db dropdb -U app restore_test
```

Lệch vài dòng do có người đang dùng app thì làm lại từ đầu bước 2.

Nếu dự án lưu file tải lên vào volume và `backup.sh` chép ra `backups/files/`, so thêm (không in gì là đạt; đổi `/data/files` nếu compose đặt chỗ khác):

```bash
diff <(cd backups/files && find objects -type f | sort) \
     <(C exec -T api sh -c 'cd /data/files && find objects -type f | sort')
```

- [ ] In `KHOP`, đã xoá `restore_test`
- [ ] Tệp khớp (hoặc dự án không lưu file)
- [ ] Ghi ngày diễn tập vào `docs/infra.md` của pilot

## Bước 3. Không mất dữ liệu, không lộ secret

Trên server:

```bash
rows app | diff ~/a7-truoc.txt -          # chỉ được khác do người dùng thao tác
docker volume ls -q --filter label=com.docker.compose.project="$(basename "$PWD")" \
  | xargs docker volume inspect -f '{{.Name}} {{.CreatedAt}}' | diff ~/a7-volumes.txt -
```

Tìm giá trị secret trong log container. Lệnh chỉ in tên biến và số dòng khớp:

```bash
for k in $(grep -oE '^[A-Z0-9_]*(PASSWORD|SECRET|KEY)[A-Z0-9_]*' .env); do
  v=$(sed -n "s/^$k=//p" .env | tail -n1 | tr -d "\"'\r")
  [ -n "$v" ] && echo "$k: $(C logs --no-color 2>&1 | grep -cF -f <(printf '%s\n' "$v"))"
done
```

Trên máy dev, trong repo pilot:

```bash
git log --all --name-only --pretty=format: | grep -E '(^|/)\.env' | sort -u   # chỉ được có file *.example
docker run --rm -v "$PWD":/repo ghcr.io/gitleaks/gitleaks:latest git /repo --redact -v
```

Gitleaks có thể báo nhầm các hash trong `.claude-stack/managed.json`. Mở log của lần deploy gần nhất trên Actions và xem không có mật khẩu.

- [ ] Volume không đổi, số dòng không giảm bất thường
- [ ] Mọi biến trong vòng lặp ra `0`
- [ ] Git không có `.env` thật, gitleaks không có phát hiện thật

Xong thì xoá file tạm: `rm ~/a7-truoc.txt ~/a7-volumes.txt ~/a7-app.txt`.

## Bước 4. Các mục vận hành còn lại và xác nhận

- [ ] Lần deploy có migration gần đây đã tạo dump trong `backups/` trước khi migrate (xem log deploy)
- [ ] Merge hai PR sát nhau: `.deploy/current` trùng commit mới nhất của nhánh deploy (`git rev-parse --short=12 origin/<nhánh>`)
- [ ] Từ 2026-12-15 không lần nào phải sửa skill, hook hoặc agent của plugin `cc` giữa chừng
- [ ] Không còn lỗi `chặn` nào mở
- [ ] Đã có ít nhất 1 bug đi qua `/cc:dev-bugfix`, hoặc ghi "không phát sinh"
- [ ] Bổ sung `docs/pilot-a7-log.md` của pilot (đang dừng ở 2026-12-15)

## Bước 5. Quyết định `v1.0`

| Tiêu chí | Đạt khi | Kết quả |
|---|---|---|
| 1, 2, 3, 6 | Đã đạt (mục 8 của plan) | Đạt |
| 4, 5 | Bước 4 xác nhận được | |
| 7 | Bước 1 và 2 đạt | |
| 8 | Bước 3 đạt | |

Đủ cả 8 mới gắn `v1.0`.

**Cần cân nhắc:** pilot mới chạy `dev` trên server dùng chung, workflow đã sửa nhiều. Caddy tự cấp TLS, deploy `prod` và server riêng **chưa từng chạy thật**. Có thể thuê một VPS tạm để deploy `prod` bằng tay, diễn tập mất server, thử backup của `0.15.0` (BK-14) rồi xoá. Việc này không bắt buộc theo tiêu chí A7.

## Sau khi làm xong

Gửi lại kết quả từng bước (đạt hay lỗi, log đã xoá secret, domain, IP). Claude sẽ cập nhật `plan-pilot-a7.md` mục 8 và `remaining-work.md`, rồi chuẩn bị tag theo [`releasing.md`](releasing.md).
