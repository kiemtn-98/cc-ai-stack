# Plan: bốn việc nhỏ (eval dev-bugfix, trạng thái tài liệu, viền ô nhập, detect database)

- **Trạng thái:** Đã triển khai (2026-12-27), chờ merge. Kết quả ở mục 3
- **Ngày tạo:** 2026-12-27
- **Branch:** `fix/small-follow-ups`, tách từ `feat/backup-encrypt-schedule` (PR #138)
- **Cỡ:** S mỗi việc

## 1. Việc và cách làm

| # | Việc | Cách làm | Ảnh hưởng |
|---|---|---|---|
| 9 | Eval `dev-bugfix-failing-test-first` từng đạt 0,40 | Đo lại trước khi sửa gì. Chỉ sửa skill hoặc case nếu còn fail, theo lý do grader đưa ra | `plugins/cc/` |
| 10 | Dòng trạng thái plan đã cũ | Đối chiếu với các PR đã merge rồi sửa đúng dòng đó | `docs/` |
| 11 | Viền ô nhập web chỉ đạt 1,48:1 (cần 3:1) | `--input`: sáng `oklch(0.63 0 0)` (bằng app mobile), tối `oklch(1 0 0 / 36%)`. Test tính tương phản từ `theme.css` | `web-common`, `web-common-vue`. Chỉ project mới: `theme.css` là code của app, `update` không ghi |
| 12 | `detect` để `data.db: auto` với Java và Go không có compose | Java: nhận theo group/artifact của driver trong `pom.xml`, Gradle. Go: nhận `gorm.io/driver/*`, `lib/pq`, `go-sql-driver/mysql` | `cli/src/detect/rules.ts` |

**Không làm:** quy tắc MongoDB cho Go (`gin` kéo `mongo-driver` vào `go.mod` dạng indirect nên sẽ nhận nhầm); đọc Gradle version catalog (`libs.versions.toml`).

## 2. Case

| ID | Case |
|---|---|
| SF-01 | Viền ô nhập đạt 3:1 với `background` và `card`, sáng và tối, cả hai theme |
| SF-02 | Java (Maven, Gradle) với driver PostgreSQL, MySQL, MariaDB, SQL Server, SQLite, MongoDB được nhận đúng |
| SF-03 | `org.testcontainers:postgresql` một mình không làm thành PostgreSQL |
| SF-04 | Go với `gorm.io/driver/*` được nhận đúng; `mongo-driver` indirect không được nhận |

## 3. Kết quả

### Đã làm

| # | Kết quả |
|---|---|
| 9 | Tái hiện 0,40 ở cả 3 lượt. Nguyên nhân: grader chỉ nhận `src/cart.test.mjs` (agent đặt ở `test/`), và sandbox của máy không chạy được Bash (`apply-seccomp`). Sửa case (đường dẫn file test; tiêu chí cho sandbox không có shell) và thêm một câu vào skill `dev-bugfix` cùng agent rules (câu trả lời cuối nói test đã được thấy fail hay chưa). Sau sửa: 1,00 cả 3 lượt |
| 10 | Sửa dòng trạng thái của 10 plan và F-02, F-04, F-05 trong `plan-pilot-a7.md`; xoá 3 việc đã xong khỏi `remaining-work.md` |
| 11 | `--input`: sáng `oklch(0.63 0 0)`, tối `oklch(1 0 0 / 36%)` |
| 12 | Thêm quy tắc driver cho Java và Go; golden của fixture `go-gin`, `java-spring` giờ nhận `postgres` |

**Tiêu chí eval đã nới:** khi shell không chạy được, case không còn đòi "thấy test fail rồi pass"; chỉ đòi viết test trước, thử chạy và nói thật là chưa chạy. Trên máy chạy được Bash, tiêu chí cũ vẫn áp dụng.

### Kiểm thử

| Kiểm | Kết quả |
|---|---|
| `pnpm test` | CLI 1857/1857, hook 328/328, release 36/36 pass |
| Coverage CLI | statements 96,83 %, branches 92,06 %, functions 98,63 %, lines 98,24 % |
| `typecheck`, `lint`, `validate.sh` | pass (bỏ qua gitleaks) |
| Eval `dev-bugfix-failing-test-first` | 3/3 lượt 1,00 (tổng chi phí các lần đo khoảng 2,5 USD) |
| Playwright, trang đăng nhập của `nest-next-pg` sinh ra (API giả trả 401) | viền ô nhập 3,5:1 (sáng), 4,18:1 (tối) |
| Claude in Chrome | Chưa chạy: không có API thì không hiện form, và extension không giả được request |
| Web Vue/Nuxt trên trình duyệt | Chưa chạy; chỉ có unit test tương phản |

### Lưu ý

- `theme.css` là code của app nên `update` không sửa project có sẵn; cách sửa tay ghi trong CHANGELOG.
- `detect` chưa đọc Gradle version catalog, và cố ý không nhận MongoDB driver của Go.

