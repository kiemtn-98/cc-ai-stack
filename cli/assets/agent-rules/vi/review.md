# Review trước khi mở PR

Làm sau khi implement task cỡ M/L, và luôn làm với việc chạm quyền, dữ liệu hoặc migration. Tác giả hay tin code của mình đúng, nên hãy review đối chiếu với yêu cầu, không dựa vào trí nhớ lúc viết.

## Checklist

Đối chiếu ma trận case, plan và diff (`git diff <nhánh-đích>...HEAD`):

1. Mỗi ID case đều có test. Liệt kê những case chưa có.
2. Mỗi test thật sự kiểm đúng case của nó: fail khi hành vi hỏng, không mock chính thứ đang kiểm, không assert rỗng.
3. Mọi code path bị đổi đều được test nào đó chạy qua. Liệt kê những path chưa được.
4. Rủi ro hồi quy: nơi khác gọi đoạn code bị đổi, helper dùng chung, migration, quyền, biến môi trường.
5. Không đổi gì ngoài plan; không có secret, code debug hay dữ liệu giả còn sót.

## Quy tắc

- Kiểm chứng từng phát hiện trong code trước khi xử lý.
- Bug trong phạm vi thì sửa theo `bugfix.md` (viết test tái hiện trước).
- Mục ngoài phạm vi, bảo mật và cần quyết định thì báo người dùng; không mở rộng phạm vi.
- Nếu tự review việc của mình, ghi rõ trong PR là chưa có review độc lập.
- Báo cáo cái đã sửa, cái bác bỏ và lý do, cái còn lại.
