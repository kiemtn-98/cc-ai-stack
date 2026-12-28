# Plan: CI không đỏ vì registry chập chờn

- **Trạng thái:** Đã triển khai 2026-12-28, chờ CI của PR và 3 đêm theo dõi
- **Ngày tạo:** 2026-12-28
- **Cỡ:** S. Chỉ đụng `ci/`, `.github/workflows/scaffold-e2e.yml` và `scripts/test/`; không đổi CLI, template hay bản phát hành
- **Nguồn:** mục "CI: kéo image có retry" trong [`remaining-work.md`](remaining-work.md)

## 1. Vì sao lịch hằng đêm đỏ

Đọc log của 14 lượt theo lịch bị đỏ (15–27/12) và lượt chạy tay ngày 28/12:

| Đêm | Nguyên nhân | Hiện trạng |
|---|---|---|
| 15, 16/12 | `playwright install --with-deps`: apt của Microsoft trả `403` | Đã có `retry 3` (PR #109) |
| 17–25/12 | `expo doctor` báo lệch phiên bản Expo ở mọi job có mobile | Đã sửa (PR #109, 26/12) |
| 22, 23/12 (thêm vào lỗi trên) | Maven Central lỗi khi tải dependency | Đã có `retry 3` (PR #109) |
| 26/12 | Test trình duyệt `C-WEB-01` ở `nest-nuxt-i18n` | Có thể đã hết nhờ bước chờ mạng ổn định (`67853d2`); chưa chứng minh được |
| **27/12** | `pnpm db:up`: Docker Hub trả `502` khi kéo `postgres:17-alpine` | **Chưa xử lý** |
| **28/12 (chạy tay)** | `ci/aws-db-role-e2e.sh`: `public.ecr.aws` trả `Data limit exceeded` | **Chưa xử lý** |

Vậy registry chỉ gây 2 lỗi gần nhất. Phần lớn chuỗi đỏ là lỗi khác và đã sửa, nên plan này không cần lớn. Mỗi đêm chạy hơn 50 job, một job lỗi mạng là cả lượt đỏ.

## 2. Chỗ kéo image chưa được bảo vệ

| Chỗ | Image | Đã từng lỗi |
|---|---|---|
| `ci/exercise-project.sh`: `pnpm db:up` | `postgres:17-alpine` | Có (27/12) |
| `ci/aws-db-role-e2e.sh`: `docker run` | `public.ecr.aws/docker/library/postgres:17-alpine` | Có (28/12) |
| `ci/parallel-slots.sh`: `pnpm db:up` ở hai worktree | `postgres:17-alpine` | Chưa |
| `ci/exercise-project.sh`: `docker run` actionlint | `rhysd/actionlint:1.7.7` | Chưa |
| `ci/exercise-project.sh`: `docker compose up --build` ngay sau bước build đã retry | Image gốc trong Dockerfile, có thể bị hỏi lại registry | Chưa |
| `ci/fake-vps/lib.sh` | `registry:2`, `docker:dind` | Chưa |
| `ci/deploy-e2e.sh`, `ci/deploy-upgrade-e2e.sh`: `docker build` | Image gốc trong Dockerfile | Chưa |
| Trong VPS giả: `compose pull` của `deploy.sh` | `postgres`, `caddy` | Chưa |

Đã có sẵn: hàm `retry` trong `ci/retry.sh` (3 lần, cách nhau 30 giây), dùng cho gitleaks, Maven, Playwright, `docker compose build`.

## 3. Cách làm

**Nguyên tắc:** chỉ retry bước **tải**, không retry bước chạy. Container không lên được hay test đỏ vẫn phải làm CI đỏ ngay.

1. **Hàm `pull_image` trong `ci/retry.sh`.** Image đã có trên máy thì bỏ qua. Chưa có thì kéo với `retry 3`. Vẫn lỗi và là image chính thức thì kéo từ nguồn thứ hai rồi `docker tag` về tên cũ:
   - `postgres:17-alpine` ↔ `public.ecr.aws/docker/library/postgres:17-alpine`.
   - Cần nguồn thứ hai vì `Data limit exceeded` là hạn mức, chờ 30 giây nhiều khả năng không hết.
2. **Kéo trước, chạy sau.** Gọi `pull_image` trước `db:up`, `docker run` actionlint, `aws-db-role-e2e.sh`, `registry:2`, `docker:dind`. Image đã có thì `docker run` và `compose up` không hỏi registry nữa.
3. **`docker compose up -d --wait`, bỏ `--build`** ở `exercise-project.sh`, vì image vừa được build ngay dòng trên.
4. **`docker build` lần đầu của mỗi app trong hai script deploy** chạy qua `retry 3`. Các lần build sau dùng lại cache.
5. **VPS giả:** thêm `--registry-mirror=https://mirror.gcr.io` cho daemon trong `ci/fake-vps/entrypoint.sh`. Daemon tự quay về Docker Hub khi mirror không có image. Không sửa `deploy.sh` của người dùng.
6. **Job `report`:** thêm `parallel` và `terraform` vào `needs`. Hiện nay nếu chỉ hai job này đỏ thì đêm đó không có issue nào được tạo.

**Không chọn:**

| Cách | Lý do |
|---|---|
| Tự chạy lại cả job khi đỏ | Che mất test chập chờn thật, tốn thêm tới 40 phút mỗi job |
| Đăng nhập Docker Hub trong CI | Thêm secret, và không giúp gì khi registry trả `502` |
| Lưu image vào cache của GitHub | Tốn hạn mức cache đang dùng cho Maven, phức tạp hơn lợi ích |
| Thêm retry vào `deploy.sh` của template | Đổi sản phẩm; pull lỗi thì deploy dừng trước migration, chạy lại là được |

## 4. Test case

Test trong repo ở `scripts/test/ci.test.mjs`, dùng `docker` giả ghi lại lời gọi, `RETRY_DELAY=0`.

| ID | Case | Mong đợi |
|---|---|---|
| CR-01 | Image đã có trên máy | Không gọi `docker pull` |
| CR-02 | Pull lỗi 2 lần rồi được | Thành công, 3 lần gọi, không dùng nguồn thứ hai |
| CR-03 | Docker Hub lỗi cả 3 lần, image chính thức | Kéo từ `public.ecr.aws`, `docker tag` về đúng tên cũ |
| CR-04 | `public.ecr.aws` lỗi cả 3 lần | Kéo từ Docker Hub, `docker tag` về đúng tên cũ |
| CR-05 | Image không chính thức (`rhysd/actionlint`) lỗi cả 3 lần | Dừng với mã lỗi, không thử nguồn thứ hai |
| CR-06 | Cả hai nguồn đều lỗi | Dừng với mã lỗi khác 0 |
| CR-07 | Mọi `docker run` image bên ngoài và `db:up` trong `ci/` | Có `pull_image` của đúng image đứng trước (test đọc script, chặn chỗ mới quên) |
| CR-08 | `exercise-project.sh` | `docker compose up` không có `--build` và không nằm trong `retry` |
| CR-09 | Workflow | `report` cần đủ mọi job có thể đỏ |
| CR-10 | `postgres` trong template đổi phiên bản mà script chưa đổi | Test đỏ (so tên image trong script với `docker-compose.yml` của template) |

Kiểm trên CI thật: PR đụng `ci/**` nên `scaffold-e2e` chạy đủ ma trận, gồm hai job deploy dùng mirror. Sau khi merge chạy tay thêm một lượt trên `main`, rồi theo dõi 3 đêm.

Round 2 và 3 (Claude in Chrome, Playwright MCP) không áp dụng: không có thay đổi giao diện.

## 5. Rủi ro

| Rủi ro | Xử lý |
|---|---|
| Retry che lỗi thật | Chỉ bọc bước tải; CR-08 giữ điều này |
| Sai tên image hoặc tag thì đỏ chậm hơn 1–2 phút | Chấp nhận; giới hạn job là 20–40 phút |
| Nguồn thứ hai có bản khác của cùng tag | Hai nơi đều là image chính thức của Docker, có thể lệch nhau ít giờ; đủ cho CI |
| `mirror.gcr.io` không có hoặc chậm | Daemon quay về Docker Hub. Cần xác nhận bằng lượt CI của PR; không đạt thì bỏ mục 3.5 |
| Bỏ `--build` làm `up` dùng image cũ | Máy CI sạch, build ngay dòng trên; khi chạy tay cũng vậy |

## 6. Tiêu chí hoàn thành

- CR-01 đến CR-10 đạt; test có sẵn trong `scripts/test/` vẫn đạt; `shellcheck` đạt.
- `scaffold-e2e` của PR xanh.
- 3 đêm liên tiếp không đỏ vì kéo image. Đêm đỏ vì lý do khác thì xử lý riêng.

## 7. Ngoài phạm vi

- npm, PyPI, Go proxy và GitHub Releases: chưa thấy lỗi trong các đêm trên.
- `ci.yml` sinh ra cho dự án người dùng: chỉ dùng `services: postgres`, image do GitHub Actions kéo.
- Test `C-WEB-01` của đêm 26/12: nếu lặp lại thì mở bug riêng, log nay đã có trace.

## 8. Cần bạn quyết định

1. Duyệt plan để triển khai?
2. Giữ mục 3.6 (báo issue cả khi `parallel` hoặc `terraform` đỏ) trong plan này? Đề xuất: có, vì chỉ sửa một dòng.

## 9. Kết quả triển khai (2026-12-28)

**Đã làm:** đủ 6 mục của phần 3, gồm cả `parallel` và `terraform` trong `report`.

**Test:**
- 10 case CR mới; 9 case đỏ trước khi sửa (CR-10 canh tên image nên xanh sẵn).
- Test script 46/46 đạt (100%), lint đạt, `shellcheck` không có cảnh báo mới so với `main`.
- `ci/aws-db-role-e2e.sh` chạy trên Docker thật: đạt.
- Không đo coverage: chỉ đổi shell và workflow. Round 2 và 3 không áp dụng.

**Chưa kiểm ở máy:** VPS giả với mirror, hai job deploy, ma trận `scaffold`. CI của PR kiểm các phần này.

**Vận hành:** không thêm biến hay secret. Sau khi merge chạy tay `scaffold-e2e` trên `main` một lần, rồi xem 3 lượt đêm.
