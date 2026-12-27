# Lỗi chập chờn `[C-WEB-01]` và trace của e2e trên CI

Ngày: 2026-12-27. Branch: `ci/e2e-failure-trace`. Trạng thái: **chưa tìm được nguyên nhân gốc**, đã thêm chỗ thu bằng chứng.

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
