# {{name}}

Quy tắc cho các AI coding agent trong repo này.

1. Tuân theo quy tắc và hồ sơ dự án trong `CLAUDE.md`; chúng áp dụng cho mọi agent, không chỉ Claude Code.
2. Stack đã khai báo nằm ở `.claude-stack/project.yaml`.
3. Plan, yêu cầu và quyết định nằm trong `docs/`. Đọc file liên quan trước khi sửa code.
4. Không sửa code trước khi plan được duyệt, và không nới lỏng test để cho pass. Không xoá volume Docker hay reset database local khi người dùng chưa đồng ý cho đúng lệnh đó.
5. Trả lời và viết tài liệu bằng tiếng Việt; code, commit và pull request bằng tiếng Anh.
6. Quy tắc từng bước nằm trong `docs/ai-rules/`: đọc `workflow.md` trước, rồi đọc file của bước đang làm (`test-matrix.md`, `plan.md`, `implement.md`, `bugfix.md`, `review.md`, `deploy.md`, `next-step.md`).
