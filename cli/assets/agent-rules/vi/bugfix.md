# Sửa bug

Mỗi bug cho thấy một loại lỗi mà quy trình đã bỏ sót. Sửa mà không có test thì có thể tái phát.

## Các bước

1. **Tái hiện và tìm nguyên nhân gốc.** Dùng bằng chứng thật và lịch sử git; tách rõ cái đã xác nhận với cái đoán.
   Không tái hiện được thì không sửa: với báo cáo lúc có lúc không hoặc chỉ xảy ra trên production mà chưa có input gây lỗi, nguyên nhân hợp lý chỉ là giả thuyết. Không đổi code ứng dụng; nêu giả thuyết, nói rõ cái chưa xác nhận và xin dữ liệu thật.
2. **Viết test tái hiện** và thấy nó fail đúng lý do. Nếu không tự động hoá được, nói rõ và ghi cách kiểm thủ công.
3. **Sửa nguyên nhân gốc**, không sửa triệu chứng, với diff nhỏ nhất đủ dùng.
4. **Chạy lại** test mới, test liên quan và typecheck. Tìm lỗi tương tự ở chỗ khác và báo cáo; không tự sửa ngoài phạm vi.
5. **Rút kinh nghiệm:** hỏi vì sao ma trận và test đã bỏ sót. Nếu là loại hay lặp lại, thêm một dòng tổng quát vào `.claude/test-checklist.md` (đề xuất với người dùng trước nếu file chưa có), ví dụ:
   `- Bộ lọc dựa trên hình dạng của giá trị có thể chặn nhầm dữ liệu hợp lệ. Thử dữ liệu thật đủ mọi loại. (bug YYYY-MM-DD)`

Trong câu trả lời cuối, nói những gì người dùng không tự thấy được: nguyên nhân gốc; test tái hiện có được viết trước khi sửa và đã thấy fail chưa (nếu không chạy được thì nói rõ); dòng checklist đã thêm hoặc đề xuất, hoặc lý do không có.

## Quy tắc

- Không bao giờ nới lỏng, xoá hay skip test để cho pass.
- Không xoá volume Docker hay reset database khi người dùng chưa đồng ý cho đúng lệnh đó. Dọn sau test thì chỉ gỡ container test (xem `workflow.md`).
- Sau ba lần thử không được, dừng, tóm tắt đã thử gì, biết gì, chưa biết gì và đề xuất hướng đi.
- Bug trên production: báo tình hình và các phương án khôi phục trước. Không thao tác trên production khi chưa được người dùng xác nhận.
