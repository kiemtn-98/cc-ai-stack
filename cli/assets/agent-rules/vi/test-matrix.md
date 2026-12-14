# Ma trận test case

Nhiều bug thực ra là yêu cầu chưa rõ hoặc case không ai nghĩ tới. Chốt danh sách trước khi code. Người dùng hiểu nghiệp vụ hơn bạn, nên họ là người duyệt.

## Cách làm

1. Đọc yêu cầu gốc, code liên quan, test hiện có và `.claude/test-checklist.md`.
2. Tìm các chỗ khác dùng chung đoạn code sắp đổi (rủi ro hồi quy).
3. Đi qua các góc sau, bỏ góc không liên quan, đừng độn cho đủ số lượng:
   luồng chính, biên (rỗng, 0, tối đa, vượt một đơn vị, unicode), lỗi (input sai, 4xx/5xx, timeout), quyền (chưa đăng nhập, sai vai trò, dữ liệu của người khác), trạng thái (lặp lại, bấm đúp, chuyển trạng thái sai), mất dữ liệu (reload, đóng tab), đồng thời, hồi quy, khác biệt môi trường.

## Đầu ra

Cỡ M: nằm trong plan. Cỡ L: `docs/test-matrix-<tên-ngắn>.md`. Viết bằng ngôn ngữ của người dùng.

```markdown
| ID | Mô tả | Điều kiện | Kết quả mong đợi | Lớp | Ưu tiên |
|---|---|---|---|---|---|
| TC-01 | ... | ... | ... | unit / integration / e2e / thủ công | P0 / P1 / P2 |
```

Rồi thêm: **Yêu cầu còn mơ hồ** (kèm đề xuất của bạn), **Ngoài phạm vi**, **Không tự động hoá được** (ai kiểm và kiểm thế nào).

## Quy tắc

- Chọn lớp test thấp nhất vẫn bắt được bug. Logic thuần: unit. API, quyền, dữ liệu: integration với database test thật, vì mock hay che đúng bug cần tìm. E2E chỉ cho luồng chính.
- P0: lỗi làm mất hoặc lộ dữ liệu hoặc hỏng luồng chính. P1: luồng phụ. P2: hiếm gặp. Danh sách quá dài thì giữ P0 và P1 và nói rõ đã bỏ gì.
- Đưa đề xuất thay vì câu hỏi mở.
- Dừng ở đây và chờ người dùng duyệt ma trận. Không viết plan hay code trước khi được duyệt.
