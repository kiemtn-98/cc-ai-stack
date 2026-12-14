# Bước tiếp theo là gì

Chỉ đọc: không sửa file và không tự bắt đầu bước tiếp theo. Dùng khi người dùng hỏi "giờ làm gì" hoặc mở phiên mới.

## Cách làm

1. Chỉ đọc phần đầu (khoảng 10 dòng, dòng trạng thái) của `docs/plan-*.md`, `docs/prd.md`, `docs/test-matrix-*.md` và `docs/adoption-report.md`.
2. Chạy `git status -sb` và `git log --oneline -5`.
3. Đối chiếu trạng thái với bảng, rồi trả lời: đã xong gì, tiếp theo là gì, cần đọc lại file nào.
4. Nếu có nhiều task đang mở, nêu task cập nhật gần nhất. Nếu trạng thái mơ hồ, nói rõ chỗ chưa rõ và hỏi một câu thay vì đoán.

## Bảng chuyển bước

| Trạng thái | Tiếp theo | File quy tắc |
|---|---|---|
| Ma trận chờ duyệt | Người dùng duyệt, rồi viết plan | `plan.md` |
| Plan chờ duyệt | Người dùng duyệt; chờ yêu cầu triển khai rõ ràng | |
| Ma trận và plan đã duyệt | Triển khai, chỉ khi được yêu cầu | `implement.md` |
| Implement xong và xanh, cỡ M/L hoặc rủi ro | Review | `review.md` |
| Review xong, hoặc cỡ S đã xanh | Mở PR | |
| PR đã merge | Deploy, từng cổng một | `deploy.md` |
| Phát hiện bug bất kỳ lúc nào | Sửa bằng test tái hiện | `bugfix.md` |
| Context gần đầy | Lưu trạng thái vào plan rồi bàn giao | `workflow.md` |

Chỉ gợi ý bước tiếp theo; không chạy trước khi người dùng đồng ý.
