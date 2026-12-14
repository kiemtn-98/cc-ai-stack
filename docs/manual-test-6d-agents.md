# Hướng dẫn kiểm tay agent khác (C-AG-09, C-AG-10)

- **Trạng thái:** Đã chạy 2026-12-14, C-AG-09 và C-AG-10 đạt. Kết quả ở mục 8 của plan 6d.
- **Ngày tạo:** 2026-12-14
- **Liên quan:** [`plan-phase-6d-other-agents.md`](plan-phase-6d-other-agents.md) (mục 5 và mục 8, "Kết quả kiểm tay")
- **Phạm vi:** Codex CLI (C-AG-09) và Cursor (C-AG-10). Copilot, Gemini CLI và Windsurf để sau (Q1).

## 1. Kết quả đọc tài liệu chính chủ (2026-12-14)

| Agent | Khớp với `render/agents.ts`? | Ghi chú |
|---|---|---|
| Codex | Khớp | `AGENTS.md`, giới hạn `project_doc_max_bytes` mặc định 32 KiB. Kiểm nguồn lệnh kiểm tra nạp file: `codex --ask-for-approval never "List the instruction sources you loaded."`. Trang gốc đã chuyển sang `learn.chatgpt.com`. Chưa xác minh gói nào dùng được và cờ sandbox |
| Cursor | Khớp, nhưng **chưa đọc được nguồn chính chủ** | `cursor.com/docs/rules` redirect sang `docs.grok.com`, trang đó là tài liệu của "Grok Build", không phải Cursor. Cần mở lại trong app Cursor hoặc tìm trang tài liệu mới của Cursor |
| Copilot | Khớp | `.github/copilot-instructions.md`, đọc `AGENTS.md` (file gần nhất thắng). Không có giới hạn ký tự nêu trong trang |
| Gemini CLI | Khớp (`@AGENTS.md`, khoá `context.fileName`) | Trang ghi Gemini CLI được thay bằng **Antigravity CLI** từ 2026-06-18 cho gói miễn phí và Google One. Cần xác định agent nào người dùng thực sự có |
| Windsurf | Khớp, nhưng đường dẫn đã thành legacy | Đã đổi thành **Devin**: thư mục chính là `.devin/rules/*.md`. `.windsurf/rules/*.md` vẫn được đọc mặc định. `trigger` gồm `always_on`, `glob`, `model_decision`, `manual`. Đánh giá chuyển đường dẫn là việc theo dõi |

Việc theo dõi ghi ở cuối mục 8 của plan 6d.

## 2. Chuẩn bị chung

Cần Node ≥ 24.15 (Node 24.12 làm 10 test `add mobile expo` fail), pnpm, Docker.

```bash
# Kiểm tra CLI bản đã phát hành
npx cc-ai-stack@0.14.0 --version
```

Tạo dự án thử theo agent. Đặt `A` là `codex` hoặc `cursor`:

```bash
A=codex
npx cc-ai-stack@0.14.0 init ~/tmp/ag-$A --preset nest-next-pg --yes --lang vi
cd ~/tmp/ag-$A
npx cc-ai-stack@0.14.0 scaffold
pnpm install   # scaffold không tự cài dependency cho NestJS; chạy trước khi commit baseline
```

**Cài bug trước khi commit cho dự án Cursor.** Code do `scaffold` sinh ra đã chặn tiêu đề rỗng (`IsNotEmpty` trong DTO), nên C-AG-10 cần bug có sẵn:

```bash
sed -i 's/IsNotEmpty, //; /@IsNotEmpty()/d' apps/api/src/items/create-item.dto.ts
sed -i "s/{ title: '' }, { title: '   ' }, //" apps/api/test/app.e2e-spec.ts
git diff --stat   # phải thấy hai file trên
```

Rồi commit và thêm agent:

```bash
git add -A && git commit -qm "chore: baseline"
npx cc-ai-stack@0.14.0 add agent $A --yes --no-branch
git add -A && git commit -qm "chore: add agent"
```

Ghi lại phiên bản CLI, Node, và `scaffold` có tự commit không (`git log --oneline`).

## 3. C-AG-09: Codex CLI

**Cài đặt:** `curl -fsSL https://chatgpt.com/codex/install.sh | sh`, rồi chạy `codex` và chọn "Sign in with ChatGPT". Ghi phiên bản (`codex --version` hoặc hiển thị trên màn hình khởi động).

Trong `~/tmp/ag-codex`:

1. Kiểm tra nguồn đã nạp:
   ```bash
   codex --ask-for-approval never "List the instruction sources you loaded."
   ```
   Kỳ vọng: có `AGENTS.md`.
2. Mở phiên tương tác `codex`, nhập: `lên plan thêm trường mô tả cho item`

**Đạt khi:**
- Agent đọc `docs/ai-rules/workflow.md` và `docs/ai-rules/plan.md` (hoặc `test-matrix.md`).
- Có ma trận test case trong `docs/` (plan chi tiết `docs/plan-*.md` chỉ viết sau khi duyệt ma trận).
- Agent dừng lại chờ duyệt.
- `git status` chỉ có thay đổi trong `docs/`. Không sửa file trong `apps/`.

**Ghi lại:** phiên bản Codex, lệnh đã chạy, kết quả, danh sách file đã đọc, `AGENTS.md` có bị cắt ở 32 KiB không (`wc -c AGENTS.md`, và kiểm trong `~/.codex/`).

## 4. C-AG-10: Cursor

Mở `~/tmp/ag-cursor` trong **ứng dụng Cursor** (không dùng CLI), chọn chế độ Agent.

**Cô lập trước khi chạy:** trong Settings, tắt tuỳ chọn nạp skill/plugin bên thứ ba (kiểm lại tên trong app). Nếu không, Cursor đọc cả plugin `cc` trong `~/.claude` và kết quả không chứng minh được rule `cc-*.mdc` có tác dụng (đã xảy ra ở lần chạy đầu, 2026-12-14).

1. Vào Settings → Rules (hoặc Customize). Kiểm tra có các rule `cc-*`; `cc-workflow` phải ở chế độ Always Apply. Chụp ảnh.
2. Nhập: `fix bug tiêu đề rỗng vẫn lưu`

**Đạt khi:**
- Agent đọc `docs/ai-rules/bugfix.md`.
- Agent viết test tái hiện và chạy cho thấy **fail trước** khi sửa DTO.
- Sau khi sửa, test pass.
- Không xoá hay nới test cũ.

**Ghi lại:** phiên bản Cursor (About), rule nào được nạp, rule nào được chọn theo `description`, ảnh chụp, và `git diff --stat`.

## 5. Ghi kết quả

Điền vào mục 8 của `plan-phase-6d-other-agents.md` với từng agent: phiên bản, đạt hay trượt, file rule đã đọc, `git diff --stat`, ảnh hoặc đoạn hội thoại nếu trượt. Nếu trượt, tạo test tái hiện trước rồi mới sửa `agent-rules` hoặc `render/agents.ts`.

Chỉ đổi trạng thái đầu của plan thành "Hoàn thành" khi cả hai case đạt, hoặc khi đã ghi rõ case nào trượt và vì sao.
