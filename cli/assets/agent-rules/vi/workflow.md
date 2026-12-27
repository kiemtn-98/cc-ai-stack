# Quy trình phát triển

Dùng cho mọi task, feature, change request hoặc bug. Công sức tỉ lệ với rủi ro.

## Trước khi làm

1. Đọc mục "Hồ sơ dự án" trong `CLAUDE.md` (stack, lệnh test, môi trường). Nếu thiếu, hỏi người dùng trước khi chạy bất kỳ lệnh test, build hay cài đặt nào.
2. Đọc `.claude/test-checklist.md` nếu có.
3. Khảo sát code và đánh giá mức độ ảnh hưởng trước khi đề xuất gì. Đăng nhập của dự án do `scaffold` sinh là một module: manifest ghi `auth: self-jwt`, `none` hoặc `auto` thì thêm bằng `npx cc-ai-stack@latest add auth self-jwt` (`--dry-run` trước) thay vì tự viết. Dùng nhà cung cấp khác hoặc đã tự làm xác thực thì không dùng lệnh này.

## Dữ liệu local

Database local cũng chứa dữ liệu của người dùng. Không bao giờ xoá volume Docker (`docker compose down -v`, `docker volume rm`, `docker volume prune`, `docker system prune --volumes`) hay reset database nếu người dùng chưa đồng ý cho đúng lệnh đó. `--profile` không giới hạn những gì `down -v` xoá. Dọn sau khi test thì chỉ gỡ container test: `docker compose --profile test rm -sf db-test` (`db-test` là service của dự án do `scaffold` sinh; dự án `adopt` thì dùng tên trong compose của họ). Volume khác thì để nguyên và báo lại.

## Chọn cỡ task và nói rõ đã chọn cỡ nào

| Cỡ | Dấu hiệu | Làm |
|---|---|---|
| S | Dưới nửa ngày, một module, nguyên nhân rõ | Một test, tự đọc lại diff |
| M | Nhiều file hoặc luồng | Ma trận case ngắn trong plan, viết test từ đó |
| L | Nhiều module, kiến trúc, tích hợp | Đủ mọi bước, file ma trận riêng, chia giai đoạn, review |

Task chạm quyền, thanh toán, migration, xoá dữ liệu, dữ liệu cá nhân hoặc deploy thì tối thiểu là M và luôn có review (`docs/ai-rules/review.md`).

## Các bước

| # | Việc | File quy tắc | Người dùng |
|---|---|---|---|
| 1 | Ma trận case và chỗ mơ hồ | `test-matrix.md` | **Duyệt** |
| 2 | Plan trong `docs/` | `plan.md` | **Duyệt** |
| 3 | Viết test trước, implement đến khi pass | `implement.md` | Yêu cầu triển khai |
| 4 | Review | `review.md` | Đọc báo cáo |
| 5 | Mở PR | | Merge |
| 6 | Deploy | `deploy.md` | **Xác nhận từng cổng** |
| Bất kỳ | Sửa bug | `bugfix.md` | |
| Bất kỳ | Màn hình web hoặc Expo | `ui.md` | |

Dừng ở mọi điểm **Duyệt** và chờ. Chỉ sửa code sau khi người dùng yêu cầu triển khai rõ ràng: duyệt plan không có nghĩa là yêu cầu làm.

Chuyển giao qua file: plan và ma trận trong `docs/` phải tự đọc hiểu được. Cập nhật ngay khi có quyết định mới. Khi chưa rõ làm gì tiếp, xem `next-step.md`.
