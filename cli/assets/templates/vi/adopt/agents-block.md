## Quy trình AI (cc-ai-stack)

{{#if hasManifest}}Stack nhận diện được nằm trong `.claude-stack/project.yaml`.
{{/if}}**Quy tắc có sẵn được ưu tiên** hơn khối này: mọi nội dung khác trong file này{{#if rules}}, và {{rules}}{{/if}}.

- Khảo sát code và lưu plan trong `docs/` trước khi sửa code; chờ duyệt.
- Không commit secret. Không chạy test vào database có dữ liệu thật.
- Không xoá volume Docker hay reset database local khi người dùng chưa đồng ý cho đúng lệnh đó.
- Quy tắc từng bước nằm trong `docs/ai-rules/`: đọc `workflow.md` trước, rồi đọc file của bước đang làm (`test-matrix.md`, `plan.md`, `implement.md`, `bugfix.md`, `review.md`, `deploy.md`, `next-step.md`).
