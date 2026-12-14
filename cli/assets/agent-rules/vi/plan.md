# Viết plan

Chỉ làm khi người dùng đã duyệt ma trận case. Không sửa code trong lúc lên plan.

## Lưu ở đâu

Lưu thành `docs/plan-<tên-ngắn>.md` (hoặc nơi dự án quy định), đầu file ghi trạng thái và ngày. Tạo `docs/` nếu chưa có. Khi plan đổi thì sửa chính file đó.

## Nội dung

- Mục tiêu.
- Hiện trạng và nguyên nhân; đánh dấu cái đã xác minh và cái là giả định.
- Hướng chọn, và các hướng đã loại kèm lý do.
- Các bước đủ cụ thể để làm theo: file, hàm, hợp đồng API, ID case trong ma trận.
- Kế hoạch kiểm thử.
- Rủi ro và rollback.
- Câu hỏi còn mở.

## Quy tắc

- Khảo sát code và đánh giá ảnh hưởng (file, module, luồng, phụ thuộc) trước khi viết.
- Plan phải tự đọc hiểu được: bước implement có thể bắt đầu từ phiên mới chỉ có file này và ma trận.
- Viết xong thì dừng và chờ người dùng duyệt. Duyệt plan không có nghĩa là yêu cầu triển khai; chỉ một yêu cầu rõ như "bắt đầu triển khai" mới là yêu cầu.
- Không giấu điều chưa chắc. Điểm nào chưa biết thì ghi vào câu hỏi còn mở.
- Khi xong việc, cập nhật plan: đã làm gì, số test và tỉ lệ pass, coverage, lưu ý vận hành (biến môi trường, config, migration).
