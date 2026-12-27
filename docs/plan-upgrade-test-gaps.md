# Plan: Bổ sung kiểm thử nâng cấp, `adopt` và `add` cho FastAPI, Spring, Go (việc #10)

- **Trạng thái:** Đã duyệt theo đề xuất (Q1, Q2 đều "Có") và triển khai 2026-12-27 trên branch `test/upgrade-gaps`. Đã merge (PR #128)
- **Ngày tạo:** 2026-12-27
- **Nguồn:** [`remaining-work.md`](remaining-work.md) #10; [`plan-phase-5b.md`](plan-phase-5b.md), [`plan-phase-5c.md`](plan-phase-5c.md), [`plan-phase-4b.md`](plan-phase-4b.md) (các mục "Chưa kiểm")
- **Cỡ task:** **M**, một PR, ≈ 1–1,5 ngày công
- **Phụ thuộc:** làm trên branch `test/upgrade-gaps` tách từ `main` sau khi PR #126 và #127 merge (cùng sửa job `upgrade`)
- **Không cần:** publish npm, server, tài khoản AWS

## 1. Mục tiêu

Trước khi phát hành phần đang dồn lại (6a, 6g, 6h, 6j, 6k, tài khoản DB `app_api`), có test tự động chứng minh:

1. Dự án FastAPI, Spring, Go sinh bằng bản trên npm (`0.14.2`) chạy `update` xong **vẫn build, test và chạy được**.
2. `adopt` rồi `remove` trên dự án Spring và Go trả repo về đúng như cũ.
3. `add` trên dự án FastAPI cho ra dự án chạy được với `uv` thật.

**Ngoài phạm vi:** Windows (#14), AWS thật (#7), EAS (#8), test nâng cấp cho Vue/Nuxt/Expo, sửa code nguồn của dự án cũ (`update` cố ý không đụng).

## 2. Hiện trạng (đọc code và chạy thử 2026-12-27)

### Đã có

| Phần | Test hiện có | Còn thiếu |
|---|---|---|
| Job `upgrade` (`scaffold-e2e.yml`) | 4 dòng: `update` (từ `0.9.0`), `add`, `add-auth`, `update-no-auth` (từ `0.14.2`) | Preset viết cứng `nest-next-pg`. `update-no-auth` chỉ kiểm file, không chạy dự án |
| `update` trên Go, Spring | Unit test với generator giả (`update-command.test.ts`) | Chưa chạy bằng toolchain thật |
| `adopt` → `remove` | `[A-01]` trên 7 fixture, có FastAPI | Không có fixture Java, Go. `[C-DET-01]` chỉ gọi `detect`, chưa gọi `adopt`/`remove` |
| `add` trên FastAPI | Unit test cho `sentry`, `mobile expo`, `auth self-jwt` | Chưa chạy bằng `uv` thật |

### Đã chạy thử trên máy

Dùng CLI `0.14.2` từ npm để sinh dự án, rồi dùng bản build hiện tại. JDK 25, Go 1.27.5 và `uv` 0.13.13 đều là bản thật.

| Thao tác | FastAPI | Spring | Go |
|---|---|---|---|
| `scaffold` bằng `0.14.2` rồi `update --yes` | exit 0 | exit 0 | exit 0 |
| `adopt` → `adopt` lần 2 (không đổi gì) → `remove` | sạch | sạch | sạch |
| `add sentry`, `add mobile expo` (dự án cũ và mới) | exit 0 | không thử | không thử |
| `add auth self-jwt`, dự án mới | exit 0 | không thử | không thử |
| `add auth self-jwt`, dự án cũ | từ chối, không đổi file | không thử | không thử |

Sau `update`, khác biệt thấy được so với dự án mới nằm ở code nguồn, test và cấu hình của `apps/api` và `apps/web`, đúng thiết kế. Danh sách so sánh bị cắt ở 40 dòng mỗi dự án, nên chưa phải kết luận đầy đủ.

**Chưa kiểm:** lint, test, build, Docker và e2e của các dự án sau thao tác trên. Đây là phần việc chính của plan.

### Phát hiện

- **F-1. `detect` không nhận đăng nhập của dự án Go.** Luật `self-jwt` trong `cli/src/detect/rules.ts` chỉ có package của Node và Python, trong khi module Go dùng `github.com/golang-jwt/jwt/v5`. Dự kiến `adopt` ghi `auth: auto` cho dự án Go có đăng nhập. Spring cần kiểm thêm.
- **F-2. Chưa có test nâng cấp server đang chạy bằng dự án thật của bản đã phát hành.** Bản tới đổi tài khoản DB của API sang `app_api`. `ci/deploy-e2e.sh` chỉ *mô phỏng* server cũ (sửa compose và `deploy.sh` của bản hiện tại), và không kiểm việc deploy bị từ chối khi server cũ thiếu `API_DB_PASSWORD`. (Bản plan đầu ghi "luôn bắt đầu từ server trống" là sai.)

## 3. Thiết kế

### 3.1 Job `upgrade`

Thêm trường `preset` vào ma trận (mặc định `nest-next-pg`) và các bước cài toolchain theo preset, chép từ job `scaffold`.

| Dòng mới | Preset | Kịch bản |
|---|---|---|
| `update-fastapi` | `fastapi-next-pg` | Sinh bằng `0.14.2` → `update` → kiểm file → chạy dự án |
| `update-spring` | `spring-next-pg` | như trên |
| `update-gin` | `gin-next-pg` | như trên |
| `add-fastapi` | `fastapi-next-pg` | `auth: none` → `add auth self-jwt` → `add sentry` → `add mobile expo` → chạy dự án |

- "Chạy dự án" là `ci/exercise-project.sh`: lint, typecheck, test, build, Docker, e2e.
- "Kiểm file" của dòng `update-*`:
  - Các file hạ tầng trùng dự án mới của bản build này (danh sách `diff` đang có của dòng `update`).
  - `git diff` của `apps/*/src`, `apps/api/internal` và thư mục migration phải rỗng. Việc này đóng giới hạn đã ghi ở plan 6h.
- Bản cũ ghim `0.14.2`. Sau mỗi lần phát hành **không** tự nâng số này: đây là bản người dùng đang có.
- Mỗi lần `add` commit trước lần sau, vì `add` dừng khi cây làm việc bẩn.

### 3.2 `adopt` round-trip

- Thêm hai fixture nhỏ `cli/test/fixtures/repos/java-spring` và `go-gin`, theo kiểu `py-fastapi` (chỉ file khai báo). `[A-01]`, `[A-02]` và `[D-21]` tự chạy trên fixture mới; cập nhật số fixture ở `[D-20]` và thêm 2 golden.
- Thêm một test trên dự án **sinh ra** cho Spring, Go và FastAPI (generator giả, bỏ phần của tool): `adopt` → `adopt` → `remove`, `git diff` rỗng. Fixture nhỏ không phủ được dự án có đủ workflow, script và Docker.

### 3.3 Sửa F-1

Thêm `github.com/golang-jwt/jwt/v5` vào luật `self-jwt`. Với Spring, chỉ thêm nếu có dependency đủ đặc trưng; không thì ghi lại giới hạn. Viết test fail trước.

### 3.4 Nâng cấp server đang chạy (F-2, đề xuất thêm, Q1)

Script mới `ci/deploy-upgrade-e2e.sh`, dùng lại `ci/fake-vps`:

1. Deploy dự án `0.14.2`, tạo một item.
2. `update` dự án, build, deploy lại khi `.env` chưa có `API_DB_PASSWORD`: phải dừng, bản cũ vẫn phục vụ.
3. Thêm mật khẩu, deploy: item cũ còn, thêm item mới được, API nối bằng `app_api`.
4. Rollback: bản trước chạy lại, dữ liệu còn.

Chạy cho một preset, `gin-next-pg` hoặc `nest-next-pg`, vì script deploy dùng chung. Tách phần dựng VPS giả ra file dùng chung thay vì chép lại.

### 3.5 File thay đổi

| File | Thay đổi |
|---|---|
| `.github/workflows/scaffold-e2e.yml` | 4 dòng ma trận, toolchain, kiểm file |
| `cli/test/fixtures/repos/{java-spring,go-gin}`, `golden/*.json` | Mới |
| `cli/test/integration/{adopt,detect}.test.ts`, một unit test round-trip | Thêm case |
| `cli/src/detect/rules.ts` | F-1 |
| `ci/deploy-upgrade-e2e.sh`, `ci/deploy-e2e.sh` | Chỉ khi duyệt Q1 |
| `CHANGELOG.md`, `docs/remaining-work.md` | F-1; bỏ #10, cập nhật các dòng đã cũ (6a, F-04, F-05) |

Không đổi file sinh ra cho người dùng, trừ khi test tìm ra lỗi.

## 4. Các bước

| Bước | Nội dung | Điểm kiểm |
|---|---|---|
| 1 | Chạy tay trên máy: 3 dự án `update-*` và `add-fastapi` qua `exercise-project.sh` | Biết trước có lỗi thật hay không, trước khi sửa CI |
| 2 | Fixture, golden, test round-trip, sửa F-1 | Test CLI xanh |
| 3 | Sửa job `upgrade` | 4 dòng mới xanh trên PR |
| 4 | F-2 nếu duyệt | Chạy xanh trên máy, rồi trên CI |
| 5 | Cập nhật tài liệu, review, PR | |

Lỗi tìm được ở bước 1, 3 hoặc 4: viết test tái hiện rồi sửa trong cùng PR nếu nhỏ. Nếu phải đổi thiết kế thì dừng và báo lại.

## 5. Ma trận case

| ID | Case | Mức | Kiểm ở |
|---|---|---|---|
| UG-01 | `update` từ `0.14.2` trên FastAPI, Spring, Go: exit 0, không xung đột | P0 | CI `upgrade` |
| UG-02 | Sau `update`, dự án qua lint, test, build, Docker, e2e | P0 | CI `upgrade` |
| UG-03 | `update` không đổi code nguồn và migration | P0 | CI `upgrade` |
| UG-04 | File hạ tầng sau `update` trùng dự án mới | P1 | CI `upgrade` |
| UG-05 | `add auth`, `add sentry`, `add mobile expo` nối tiếp trên FastAPI, dự án chạy được | P0 | CI `upgrade` |
| UG-06 | `adopt` → `adopt` → `remove` trên fixture Java, Go: `git diff` rỗng | P0 | Integration |
| UG-07 | Như UG-06, trên dự án sinh ra của 3 backend | P1 | Unit |
| UG-08 | `detect` nhận `self-jwt` trên dự án Go có đăng nhập; Go không có đăng nhập thì không nhận | P1 | Unit |
| UG-09 | Server `0.14.2` có dữ liệu: deploy bản mới, thiếu mật khẩu thì dừng, đủ thì giữ dữ liệu, rollback được | P0 | CI `deploy` (Q1) |

**Ba round test:**

- **Round 1:** toàn bộ test CLI kèm coverage, không thấp hơn hiện tại (lines 98,52%).
- **Round 2 (Chrome):** mở dự án Go sau `update`, thêm item, tải lại trang.
- **Round 3 (Playwright MCP):** dự án FastAPI sau `add`: đăng ký, đăng nhập, thêm item, đăng xuất, xem console.

## 6. Rủi ro

| Rủi ro | Xử lý |
|---|---|
| CI dài hơn: thêm 4 job trên PR đụng scaffold. Các job tương đương hiện mất khoảng 3–5 phút, chạy song song | Chấp nhận. Nếu nghẽn runner thì chuyển `update-spring` sang chỉ chạy hằng đêm |
| Tải ngoài mạng lỗi tạm thời (Maven 429, GitHub 503 như ở PR #126) | Dùng lại cache Maven và `ci/retry.sh` |
| Dự án `0.14.2` hỏng vì dependency ngoài thay đổi, không phải vì `update` | Khi fail, chạy dự án cũ **chưa** `update` để so trước khi kết luận |
| Fixture trông giống secret | Không đặt giá trị khoá trong fixture; chạy `validate.sh` |

Rollback: revert PR. Ngoài F-1, PR chỉ thêm test và CI.

## 7. Cần quyết định

| # | Câu hỏi | Đề xuất |
|---|---|---|
| Q1 | Làm luôn F-2 (nâng cấp server đang chạy)? Phần này ngoài #10, thêm ≈ 0,5–1 ngày công | **Có.** Đây là đường mọi server đang chạy phải đi qua ở bản phát hành tới, và lỗi ở đó ảnh hưởng production |
| Q2 | 4 dòng `upgrade` mới chạy trên mọi PR đụng scaffold hay chỉ hằng đêm? | **Trên PR**, để lỗi lộ ra trước khi merge |

## 8. Kết quả triển khai

Triển khai 2026-12-27 trên branch `test/upgrade-gaps`.

### Việc đã làm

- `ci/upgrade-project.sh`: logic của job `upgrade` chuyển ra script, chạy được cả ngoài CI. Thêm 4 dòng `update-fastapi`, `update-spring`, `update-gin`, `add-fastapi`.
- `ci/deploy-upgrade-e2e.sh` và job `deploy-upgrade` (UG-09). Phần VPS giả tách ra `ci/fake-vps/lib.sh`, dùng chung với `deploy-e2e.sh`.
- `adopt` round-trip: fixture `java-spring`, `go-gin` cùng golden; test `[UG-07]` trên dự án sinh ra của 3 backend.
- `detect` nhận đăng nhập tự phát hành token của Go và Java (F-1).
- `scripts/test/ci.test.mjs`: thêm `deploy-upgrade` vào danh sách job mà `report` phải chờ.

### Kiểm thử

| Loại | Kết quả |
|---|---|
| Test CLI (vitest) | 1602/1602 (100%). Coverage: lines 98,52%, statements 97,09%, branches 92,92%, functions 98,59% |
| Hook | 328/328 |
| Release script | 30/30 |
| Lint, typecheck, `validate.sh`, gitleaks (Docker) | Đạt |
| `ci/upgrade-project.sh`, trên máy | 8/8 kịch bản |
| `ci/deploy-upgrade-e2e.sh`, `ci/deploy-e2e.sh`, trên máy | Đạt |
| Round 2 (Claude in Chrome), dự án Gin sau `update` | Đạt: thêm item tiếng Việt có thẻ HTML, tải lại |
| Round 3 (Playwright MCP), dự án FastAPI sau `add` | Đạt: đăng ký, mật khẩu ngắn, thêm item, đăng xuất (API trả 401), sai mật khẩu, đăng nhập lại, cookie `httpOnly`, màn 360px |
| Review độc lập | 9 phát hiện, đã xử lý cả 9 |

Test `[D-02]`, `[C-DET-01]`, `[UG-08]` đã fail trước khi sửa `detect`.

**Trên máy** khác CI ở ba điểm: cổng DB là 5442/5443, `playwright install` không có `--with-deps`, và VPS giả giữ volume (`E2E_KEEP_VOLUME=1`). `deploy-e2e.sh` chạy trước lần sửa cuối theo review; lần sửa đó không đổi file này, chỉ đổi comment của `lib.sh`.

### Lưu ý vận hành

- Bản cũ trong các job nâng cấp ghim `0.14.2`. Không nâng số này sau khi phát hành.
- Giới hạn của `detect`: module Go chưa chạy `go mod tidy` (mọi dòng là `// indirect`) sẽ không được nhận là có đăng nhập.
- `detect` vẫn để `data.db: auto` với dự án Java và Go không có file compose; ghi ở [`remaining-work.md`](remaining-work.md).
- Không đổi file sinh ra cho người dùng.
