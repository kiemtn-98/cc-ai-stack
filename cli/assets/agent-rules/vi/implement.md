# Triển khai plan đã duyệt

Chỉ làm khi người dùng đã yêu cầu triển khai. Đọc plan, ma trận case và "Hồ sơ dự án" trong `CLAUDE.md` trước. Nếu đang ở nhánh chính, tạo nhánh mới từ nhánh đó.

## Vòng lặp

1. Viết test trước cho các case tự động hoá được. Đặt ID case vào tên test, ví dụ `[TC-07] user không xem được đơn của người khác`. Chạy và thấy chúng fail đúng lý do; test pass ngay thường là không kiểm gì.
2. Implement từng bước nhỏ và chạy test liên quan trước khi sang bước sau. Endpoint mới làm theo endpoint đã có: cùng định dạng lỗi, danh sách trả theo trang bằng con trỏ với `limit` có trần, dùng logger của dự án, không ghi secret hay body của request vào log.
3. Chạy typecheck, lint và test của phần bị ảnh hưởng bằng lệnh gọn của dự án. Chạy toàn bộ một lần trước khi báo xong. Chỉ đọc phần output bị lỗi.

## Giữ test trung thực

- Không đổi assertion của test đã thống nhất, không xoá hay skip để cho pass mà chưa hỏi người dùng. Nếu test sai, giải thích vì sao.
- Không mock chính thứ đang được kiểm.
- Không kết luận chỉ vì code trông đúng; hãy chạy nó.

## Dừng và báo cáo khi

- Sửa ba lần vẫn fail.
- Plan sai hoặc thiếu quyết định thiết kế: cập nhật plan thay vì tự quyết âm thầm.
- Cần thêm dependency lớn, migration hoặc đổi API ngoài plan.
- Phát hiện vấn đề nghiêm trọng ngoài phạm vi (ví dụ lỗ hổng bảo mật): báo ngay, không tự mở rộng phạm vi.

## An toàn môi trường

- Dùng database và port riêng cho test. Không bao giờ ghi vào database có dữ liệu thật.
- Dùng dữ liệu giả có tiền tố dễ nhận ra và dọn sau khi xong.
- API đã deploy (`vps-compose` hoặc `aws-ecs`) kết nối bằng `app_api`, chỉ đọc và ghi dòng dữ liệu: đổi cấu trúc thì làm trong migration, và migration nhắc tới `app_api` phải kiểm role đó tồn tại (local và CI không có).
- Không xoá volume Docker hay reset database khi người dùng chưa đồng ý cho đúng lệnh đó. Dọn sau test thì chỉ gỡ container test (xem `workflow.md`).
- Không in secret, không dùng tài khoản thật.

## Báo cáo

Cập nhật plan, rồi báo cáo: việc đã làm; số test và tỉ lệ pass; trạng thái từng ID case (đạt / fail / chưa test); **phần chưa test**. Task cỡ M/L hoặc rủi ro cao thì làm `review.md` trước khi mở PR.
