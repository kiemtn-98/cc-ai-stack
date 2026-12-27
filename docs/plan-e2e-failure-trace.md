# Lỗi chập chờn của e2e trên compose (`[C-WEB-01]`)

Ngày: 2026-12-27. Branch: `ci/e2e-failure-trace`. Trạng thái: **đã tìm được nguyên nhân gốc và sửa** (xem "Nguyên nhân và cách sửa"). Phần dưới giữ lại quá trình điều tra. Đã merge (PR #129)

## Triệu chứng

`[C-WEB-01]` không thấy ô Email sau 5 giây, chỉ ở lượt e2e chạy với stack compose. Ba lần: `nest-next-i18n-vi-only` và `fastapi-nuxt-sentry` (run 51989066432, lượt 1), `nest-nuxt-i18n` (nightly 52020156696). Chạy lại thì pass.

## Đã xác nhận (từ log container của 3 job)

- Trang của `[C-WEB-01]` **không gửi request API nào** (không có `/api/auth/me`, không có `/api/items`), trong khi các trang khác chạy cùng lúc gọi bình thường.
- Đó là trang ẩn danh được tải đầu tiên, ngay sau khi container `web` khởi động.
- API không báo lỗi, không có giới hạn tần suất nào bị chạm.

## Chưa xác nhận

Vì sao trang không gửi request: JavaScript không tải được, không chạy, hay request bị treo trước khi tới API.

## Đã thử mà không tái hiện được

- Khoảng 60 lượt e2e trên máy local (`nest-next`, `nest-nuxt` + i18n), có tạo lại container và giới hạn 2 core.
- 600 lượt tải trang trong lúc liên tục tạo/xoá container và network.
- Giả thuyết `ERR_NETWORK_CHANGED` (Docker đổi card mạng): đổi địa chỉ IP trong một network namespace riêng, Chromium không huỷ request. **Bỏ giả thuyết.**

Không sửa code của project được sinh ra và không nới timeout của test, vì chưa biết nguyên nhân.

## Đã làm

- `ci/exercise-project.sh`: hàm `browser_tests` chạy e2e với `--trace=retain-on-failure`, khi lỗi thì in `error-context.md` (có cấu trúc trang) ra log.
- `.github/workflows/scaffold-e2e.yml`: job `scaffold` và `upgrade` upload thêm `apps/web/test-results` khi lỗi.
- `scripts/test/ci.test.mjs`: `[C-E2E-01]`, `[C-E2E-02]`, `[C-E2E-03]`.

## Kết quả kiểm tra

- `test:release`: 33/33 pass (100%). Ba test mới fail trước khi sửa. Không đo coverage (script shell và workflow).
- `actionlint`: chỉ còn 2 ghi chú SC2015 có sẵn. `bash -n` pass.
- Trên stack compose thật với một test cố tình lỗi: exit 1, log có cấu trúc trang, có `trace.zip`.
- Không chạy round 2/3 trên trình duyệt: thay đổi không đụng tới giao diện.

## Khi lỗi xảy ra lần nữa

1. Tải artifact `scaffold-<tên>` của run.
2. `pnpm exec playwright show-trace trace.zip`: xem tab Network (request nào fail hoặc treo) và Console.
3. Sửa theo bằng chứng đó, kèm test tái hiện.

Lưu ý: trace chứa cookie của tài khoản test trên database tạm của CI; repo public nên artifact tải được. Không dùng cách này cho stack có dữ liệu thật.

## Nguyên nhân và cách sửa

Trace của lần lỗi đầu tiên sau khi bật (run 52032366461, `nest-next-pg` và `nest-next-no-auth`) cho thấy file JS của trang bị `net::ERR_NETWORK_CHANGED`. Docker vẫn đang cấu hình mạng cho container vừa khởi động, Chromium huỷ request đang tải khi mạng của máy thay đổi, nên trang thiếu script và không hydrate. Giả thuyết đã bỏ ở trên là đúng: việc không tái hiện được trên máy local không bác bỏ được nó.

Sửa: `ci/exercise-project.sh` gọi `settle_network` sau `docker compose up`, đợi tới khi `ip monitor` không thấy thay đổi nào trong 5 giây (tối đa 12 lượt, khoảng 1 phút). Không sửa code của project được sinh ra, không nới timeout.

- Test: `[C-E2E-04]`, `[C-E2E-05]`, `[C-E2E-06]`; `test:release` 36/36 pass (100%). Không đo coverage.
- `ip monitor` thật trong network namespace riêng: mạng yên thì đợi 5 giây, thêm cặp veth giữa chừng thì đợi 10 giây.
- Chỉ CI mới xác nhận được lỗi hết hẳn; lỗi chập chờn nên một lượt xanh chưa đủ, theo dõi thêm vài lượt nightly.
- Ai chạy `E2E_BASE_URL=... pnpm e2e` ngay sau `docker compose up` trên Linux cũng có thể gặp lỗi này; chạy lại là qua.

## Lỗi chập chờn thứ hai: e2e FastAPI

Run 52032366461, `fastapi-vite-expo`: `test_auth.py` gọi `create_app()` từ hai thread cùng lúc. FastAPI và pydantic không an toàn khi dựng app như vậy; kết quả là `UnsupportedFieldAttributeWarning`, mà pytest coi là lỗi. Server thật chỉ dựng app một lần nên không bị.

- Tái hiện: dựng app đồng thời trên Python 3.13.18 với `sys.setswitchinterval(1e-6)`, 3/1000 cặp ra đúng cảnh báo đó.
- Sửa: `auth-fastapi/overlay/tests/e2e/test_auth.py` tạo client ở thread chính, chỉ gửi request song song; `new_client` có `assert` chặn việc dựng app ở thread khác. Cập nhật golden (chỉ hash của file này đổi).
- Kiểm tra trên project sinh từ `fastapi-next-pg`: `lint`, `typecheck` pass; unit test api 94 pass, 2 skip, coverage 98,95% (`src/app`); web 65/65 pass; `tests/e2e` xanh 40/40 lượt. Test CLI 1602/1602 pass.
- Project đã sinh ra trước đó nhận bản sửa qua `update`.
