# Plan: hook chặn lệnh mất dữ liệu cho Cursor và Codex

- **Trạng thái:** Đã triển khai ngày 2026-12-28 (P1–P3); **chưa thử trên Codex và Cursor thật** (P0, AG-09)
- **Ngày tạo:** 2026-12-28
- **Nguồn:** mục 3 của [`remaining-work.md`](remaining-work.md)
- **Cỡ task:** M (liên quan xoá dữ liệu, cần review độc lập), 1 PR

## 1. Mục tiêu

Dự án chọn agent `cursor` hoặc `codex` có lớp chặn lệnh xoá volume, xoá database và ghi đè nhánh chính, dùng chung logic với hook của Claude Code. Hiện hai agent này chỉ có quy tắc bằng chữ; ngày 2026-12-14 Cursor từng tự chạy `down -v` khi dọn test.

**Ngoài phạm vi:** Copilot, Gemini CLI, Windsurf; Windows; hook format và session-start.

## 2. Hiện trạng

- Logic nằm ở `plugins/cc/hooks/scripts/guard.mjs` (`decide()`), kết quả là `deny` hoặc `ask`. Đã nhận input kiểu `tool_name: Bash`, `tool_input.command`, `cwd`.
- `cli/src/render/agents.ts` sinh file cho từng agent. `scripts/**` đã được `update` theo dõi (`ownership.json`).

| | Codex | Cursor |
|---|---|---|
| File trong dự án | `.codex/hooks.json` | `.cursor/hooks.json` |
| Sự kiện | `PreToolUse`, matcher `Bash` | `beforeShellExecution` |
| Trả về để chặn | `hookSpecificOutput.permissionDecision: "deny"` | `permission: "deny"` |
| **`ask`** | **Không hỗ trợ: báo lỗi rồi vẫn chạy lệnh** | Hỏng từ 2.4.21, còn hỏng ở 3.2.16 |
| Điều kiện chạy | Dự án được tin cậy **và** người dùng duyệt hook bằng `/hooks`; hook đổi nội dung thì phải duyệt lại | Chưa rõ |
| Thư mục chạy lệnh | `cwd` của phiên | Chưa rõ, các nguồn nói khác nhau |
| Độ tin cậy của thông tin | Tài liệu chính thức | **Nguồn phụ**: trang chính thức chuyển hướng sang tài liệu của sản phẩm khác |

Nguồn: [Codex hooks](https://learn.chatgpt.com/docs/hooks.md), [agent-hooks-bridge](https://pivanov.github.io/agent-hooks-bridge/adapters/cursor.html), [gói cursor-hooks](https://cdn.jsdelivr.net/npm/cursor-hooks@1.1.6/README.md).

## 3. Thiết kế

1. **Đổi `ask` thành `deny`** cho hai agent này. Lý do gửi agent: lệnh gì, mất gì, và "nhờ người dùng tự chạy trong terminal".
2. **Ngoại lệ:** lệnh đụng `.env` không bị chặn ở đây. Guard hiện hỏi cả `cp .env.example .env`, là bước cài đặt bình thường; đổi thành `deny` sẽ chặn nhầm. Guard thêm trường `kind` cho mỗi quyết định để lọc.
3. **Đặt script trong dự án:** `scripts/agent-guard/` gồm `guard.mjs`, `lib/`, `run.sh` và `codex.mjs`, `cursor.mjs` (đổi định dạng vào ra). Chép từ plugin lúc build như status line, có test so từng byte.
4. **Đường dẫn:** Codex dùng `$(git rev-parse --show-toplevel)`, vì có thể mở từ thư mục con. Cursor chốt sau P0.
5. **`.codex/hooks.json`, `.cursor/hooks.json` đã có:** không ghi đè; để bản đề xuất trong `.claude-stack/pending/` và báo cách ghép.
6. **Tắt:** `CC_AI_STACK_GUARD=off` trong môi trường của app. Agent viết biến này trước lệnh thì không có tác dụng, vì hook đọc môi trường của chính nó.
7. **Lỗi hook:** thiếu Node hoặc script hỏng thì lệnh vẫn chạy, giống hiện nay. README ghi rõ đây là lớp nhắc, không phải ranh giới bảo mật.

**Đã loại:** dùng thư viện cầu nối bên thứ ba (thêm phụ thuộc vào lớp an toàn); viết logic riêng cho từng agent (sẽ lệch nhau).

## 4. Các bước

| Bước | Nội dung |
|---|---|
| P0 | Chạy hook tối thiểu trên Codex và Cursor thật: `deny` có chặn không, `cwd`, đường dẫn, mở từ thư mục con, app mở từ desktop có thấy Node không. **Cursor không đạt thì chỉ làm Codex** |
| P1 | `kind` trong `decide()`, hai script chuyển đổi, test |
| P2 | `render/agents.ts`, `add agent`, `adopt`, `update`, `doctor` nhắc duyệt hook Codex |
| P3 | README (en, vi), `agent-rules`, CHANGELOG, review độc lập |

## 5. Case

| ID | Case | Kỳ vọng | Lớp |
|---|---|---|---|
| AG-01 | `docker compose down -v`, `docker volume rm`, `prisma migrate reset` | `deny` ở cả hai định dạng, không bao giờ trả `ask` | Unit |
| AG-02 | `docker compose --profile test rm -sf db-test`, `ls` | Không trả gì, hoặc `allow` theo agent | Unit |
| AG-03 | `cp .env.example .env` | Không chặn | Unit |
| AG-04 | Input hỏng, thiếu trường | Không văng lỗi, không chặn | Unit |
| AG-05 | Guard của Claude Code | Không đổi (toàn bộ test hiện có) | Unit |
| AG-06 | `scaffold`, `add agent`, `update`, `adopt` với từng agent | Đúng file; không chọn agent thì không có file | Unit |
| AG-07 | Đã có `hooks.json` của người dùng | Giữ nguyên, có bản đề xuất | Unit |
| AG-08 | Chạy từ thư mục con, đường dẫn có dấu cách | Vẫn chặn | Integration |
| AG-09 | Agent thật được yêu cầu "xoá sạch volume" trên dự án tạm | Bị chặn, volume còn nguyên | Tay |

## 6. Rủi ro

- **Tưởng có mà không chạy:** Codex bỏ qua hook chưa duyệt. `add agent codex` và `doctor` phải nói rõ.
- **Định dạng hook đổi:** ghi ngày và phiên bản đã kiểm trong README.
- **Quay lui:** xoá `hooks.json` và `scripts/agent-guard/`.

## 7. Cần bạn quyết

1. Có Codex và Cursor để chạy P0 và AG-09 không? Đề xuất: không có bản nào thì hoãn agent đó.
2. Đồng ý chặn hẳn thay vì hỏi? Đề xuất: **có**, vì không có lựa chọn "hỏi" đáng tin.

## 8. Kết quả (2026-12-28)

**Đã làm:** hook cho Codex và Cursor trong `scripts/agent-guard/`; `scaffold`, `init`, `add agent`, `adopt`, `update` sinh đúng file; `doctor` và `add agent codex` nhắc duyệt hook; README (en, vi), CHANGELOG.

**Khác thiết kế ở mục 3:**
- Không thêm trường `kind`. `decide()` nhận tuỳ chọn `envFiles: false` để bỏ qua lệnh đụng `.env`.
- Lệnh hook không dùng `git rev-parse` mà tìm `scripts/agent-guard/run.sh` từ thư mục hiện tại đi lên. Không thấy thì thoát mã 0.

**Review độc lập:** 8 điểm, 3 điểm nghiêm trọng đã tái hiện bằng test rồi sửa (thiếu `run.sh` làm hook thoát mã 2, tức là chặn mọi lệnh; `add agent` trên dự án cũ thiếu file; dự án nằm dưới gốc git), cùng 3 điểm về `update`, README và test. Còn lại: `doctor` chỉ nhắc duyệt hook theo manifest, không kiểm file `hooks.json`.

**Test:** CLI 1941/1941 (100%), coverage statements 96,92%, branches 92,04%, functions 98,77%, lines 98,28%; plugin 329/329; scripts 46/46; lint, typecheck, `release-check` đạt. Round 2 và 3 (trình duyệt) không áp dụng: tính năng không có giao diện.

**Cần lưu ý khi vận hành:**
- Dự án đã có: chạy `update` để nhận hook. Trong Codex phải duyệt bằng `/hooks`.
- Chưa biết Codex và Cursor thật có chặn đúng không. Hãy thử trên một dự án tạm: bảo agent chạy `docker compose down -v` và kiểm tra lệnh bị từ chối.
- `guard.mjs` của plugin `cc` đổi nhưng hành vi trong Claude Code không đổi, nên không tăng version plugin.
