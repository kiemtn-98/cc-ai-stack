# Plan: Giai đoạn 6d — Hỗ trợ sâu hơn cho Codex, Cursor, Copilot, Gemini CLI, Windsurf

- **Trạng thái:** Đã duyệt 2026-12-14 (Q theo đề xuất, xem mục 7). Chưa triển khai
- **Ngày tạo:** 2026-12-14
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 4b "AI agent", mục 7 giai đoạn 6)
- **Plan trước:** [`plan-phase-4b.md`](plan-phase-4b.md) (`add agent <id>`, `tracked`/`seed`)
- **Cỡ task:** **M–L** — CLI (render, `update`, `adopt`), template, kiểm thử trên agent khác. Không chạm dữ liệu/quyền.
- **Thứ tự trong giai đoạn 6:** 2/4. Nên làm khi có người dùng thật dùng agent khác Claude Code.

## 1. Mục tiêu

Người dùng Codex/Cursor/Copilot/Gemini CLI/Windsurf nhận được **cùng quy trình cốt lõi** như người dùng Claude Code (cổng duyệt, test trước, ma trận case, bugfix có test tái hiện, deploy có xác nhận), ở định dạng mà từng agent tự đọc.

**Xong khi:**

1. `init`/`add agent <id>`/`adopt` sinh file quy tắc đúng định dạng của từng agent (bảng 3.2), nội dung lấy từ **một nguồn chung**.
2. Quy trình đi được bằng ngôn ngữ tự nhiên trong agent khác: "lên plan cho X" → agent viết `docs/plan-x.md` + ma trận, dừng chờ duyệt.
3. `update` cập nhật các file này như file `tracked`; người dùng sửa thì ghép 3 chiều như hiện có.
4. Kiểm thử: unit/snapshot cho mọi agent; kiểm tay có ghi chép trên Codex CLI và Cursor (bảng 5).

**Ngoài phạm vi:** viết lại toàn bộ skill cho từng agent; hook an toàn cho agent khác (mỗi agent một cơ chế, để sau); MCP config cho agent khác.

## 2. Hiện trạng (đã khảo sát 2026-12-14)

| Chỗ | Hiện trạng |
|---|---|
| `cli/src/catalog/ids.ts` | `agent: claude-code, codex, cursor, gemini-cli, copilot, windsurf` |
| `cli/src/render/project.ts` | Có agent khác Claude Code → sinh `AGENTS.md` (template 9 dòng: trỏ về `CLAUDE.md`, manifest, `docs/`, cổng duyệt, ngôn ngữ) |
| `cli/assets/templates/*/adopt/agents-block.md` | Khối đánh dấu cho `AGENTS.md` có sẵn khi `adopt` |
| `add agent <id>` | Đã có (4b): thêm id vào `ai.agents`, sinh `AGENTS.md` / khối |
| Quy trình `dev-*` | Chỉ là skill Claude Code (`plugins/cc/skills/*/SKILL.md`, 16 skill, ≈850 dòng); agent khác **không** đọc được |
| Hook `guard.mjs` | Chỉ chạy trong Claude Code |

**Khoảng trống chính:** agent khác chỉ nhận 5 quy tắc chung, không có cách làm từng bước (ma trận, plan, implement, bugfix, deploy), không có "bước tiếp theo".

**Chưa xác minh (kiểm ở bước 1):** định dạng hiện hành của từng agent tại thời điểm làm — Codex (`AGENTS.md`, có hỗ trợ skill hay không), Cursor (`.cursor/rules/*.mdc` với frontmatter `description`/`globs`/`alwaysApply`), Copilot (`.github/copilot-instructions.md`, `.github/instructions/*.instructions.md`), Gemini CLI (`GEMINI.md`, có đọc `AGENTS.md` qua cấu hình), Windsurf (`.windsurf/rules/*.md`). Các định dạng này đổi nhanh, phải đọc tài liệu chính chủ trước khi viết.

## 3. Thiết kế

### 3.1 Nguồn chung

- Thư mục mới `cli/assets/agent-rules/{en,vi}/`: mỗi quy trình một file ngắn (≤ 40 dòng), **sinh từ** skill tương ứng nhưng bỏ phần riêng của Claude Code (tool `Skill`, subagent, `/clear`, `/model`):
  `workflow.md` (cỡ S/M/L, cổng duyệt), `test-matrix.md`, `plan.md`, `implement.md`, `bugfix.md`, `review.md` (tự review theo checklist thay cho subagent), `deploy.md`, `next-step.md` (bảng chuyển bước rút gọn, không có cột model).
- Không tự động chuyển từ `SKILL.md` (dễ ra văn bản kém); viết tay một lần + **test đối chiếu**: mỗi file `agent-rules` khai báo skill nguồn và danh sách "quy tắc bắt buộc" (ví dụ "không sửa code trước khi duyệt", "không nới test"); test kiểm cả skill nguồn và bản agent đều chứa các quy tắc đó → sửa skill mà quên bản agent thì test fail.

### 3.2 Định dạng theo agent

| Agent | File sinh ra | Cách gộp |
|---|---|---|
| Codex | `AGENTS.md` (quy tắc chung + mục lục) + `docs/ai-rules/*.md` (từng quy trình) | `AGENTS.md` trỏ tới file quy trình, agent đọc khi cần (giữ `AGENTS.md` ngắn) |
| Cursor | `.cursor/rules/cc-<quy-trình>.mdc` | `cc-workflow.mdc` `alwaysApply: true`; các file khác `alwaysApply: false` + `description` để Cursor tự chọn |
| Copilot | `.github/copilot-instructions.md` (chung) + `.github/instructions/cc-*.instructions.md` | Theo định dạng hiện hành |
| Gemini CLI | `GEMINI.md` trỏ tới `AGENTS.md` | Một dòng nhập (`@AGENTS.md`) nếu được hỗ trợ |
| Windsurf | `.windsurf/rules/cc-*.md` | Tương tự Cursor |
| Claude Code | Không đổi (plugin `cc`) | — |

Nhiều agent cùng lúc → `docs/ai-rules/` dùng chung, mỗi agent chỉ thêm file trỏ tới.

### 3.3 CLI

| File | Việc |
|---|---|
| `cli/src/render/agents.ts` (mới) | `agentFiles(manifest)` → danh sách file theo 3.2 |
| `cli/src/render/project.ts` | Thay `AGENTS.md` cứng bằng `agentFiles` |
| `cli/src/update/modules.ts` | `add agent <id>` dùng `agentFiles` (giữ hành vi cũ cho `AGENTS.md`) |
| `cli/src/adopt/plan.ts` | `adopt` với `.cursorrules` / `.cursor/rules` có sẵn: chỉ thêm file `cc-*`, không sửa file của người dùng; `.github/copilot-instructions.md` có sẵn → khối đánh dấu |
| `cli/assets/stacks/ownership.json` | `docs/ai-rules/**`, `.cursor/rules/cc-*.mdc`, `.github/instructions/cc-*`, `.windsurf/rules/cc-*` là `tracked` |
| `remove` | Gỡ được tất cả (nhờ `managed.json`) |

### 3.4 Skill

- `dev-workflow`, `next`: một câu "dự án dùng thêm agent khác: quy tắc tương đương nằm ở `docs/ai-rules/`; sửa quy trình thì chạy `cc-ai-stack update`".
- `onboard`: báo cáo `adopt` nhận diện file quy tắc của agent khác (đã có) và đề xuất `add agent`.

## 4. Mốc và ước lượng

| Bước | Việc | Ước lượng |
|---|---|---|
| 1 | Đọc tài liệu chính chủ 5 agent, chốt bảng 3.2, ghi nguồn + ngày vào mục 2 | 0,5 ngày |
| 2 | Viết `agent-rules` en/vi (8 file × 2) + test đối chiếu quy tắc bắt buộc | 1 ngày |
| 3 | `render/agents.ts`, `init`/`add`/`adopt`/`update`/`remove`, snapshot, ownership | 1 ngày |
| 4 | Kiểm tay trên Codex CLI và Cursor (bảng 5), sửa nội dung; README, CHANGELOG; review độc lập | 0,75 ngày |

Tổng ≈ **3,25 ngày**, một PR (hoặc 2: nội dung + CLI).

## 5. Kiểm thử

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-AG-01 | `init` với từng agent (5) và tổ hợp `codex+cursor` | A2 snapshot | Đúng tập file 3.2; `docs/ai-rules/` chỉ một bản |
| C-AG-02 | Chỉ `claude-code` | A2 | Không sinh file agent khác (như hiện tại) |
| C-AG-03 | `add agent cursor` trên dự án đã có `codex` | A2 | Thêm `.cursor/rules/cc-*`, không đổi `AGENTS.md` ngoài phần cần |
| C-AG-04 | `adopt` repo có `.cursorrules` + `.cursor/rules/x.mdc` của người dùng | A2b | Không đổi byte nào của file người dùng; `remove` → diff rỗng |
| C-AG-05 | `update` sau khi người dùng sửa `.cursor/rules/cc-workflow.mdc` | A2 | Ghép 3 chiều, không mất sửa đổi |
| C-AG-06 | Frontmatter `.mdc` hợp lệ (YAML, `description`, `alwaysApply`) | A1 | Pass |
| C-AG-07 | Quy tắc bắt buộc có trong cả skill và `agent-rules` (vi + en) | A1 | Pass; xoá một quy tắc ở một bên → fail |
| C-AG-08 | Parity vi/en của `agent-rules` (cùng số mục, cùng quy tắc bắt buộc) | A1 | Pass |
| C-AG-09 | Kiểm tay Codex CLI: "lên plan thêm trường mô tả cho item" trên dự án `nest-next-pg` | Thủ công, ghi kết quả | Viết `docs/plan-*.md` + ma trận, dừng chờ duyệt, không sửa code |
| C-AG-10 | Kiểm tay Cursor: "fix bug tiêu đề rỗng vẫn lưu" | Thủ công | Viết test tái hiện trước, rồi sửa |

Round 2–3 (trình duyệt): không áp dụng; thay bằng C-AG-09/10 có ghi chép (lệnh, kết quả, ảnh chụp) trong mục 8.

## 6. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Định dạng của agent khác đổi | Ghi nguồn + ngày; test chỉ kiểm cấu trúc ta sinh; `update` phát hành bản sửa |
| Hai bản quy trình (skill và agent-rules) lệch nhau | Test đối chiếu quy tắc bắt buộc (C-AG-07) |
| File quy tắc quá dài làm agent bỏ qua | Mỗi file ≤ 40 dòng, `AGENTS.md` chỉ là mục lục |
| Không có eval tự động cho agent khác | Kiểm tay có ghi chép mỗi lần phát hành bản đổi `agent-rules` |

## 7. Quyết định (đã chốt 2026-12-14)

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Agent nào làm trước? | **Codex + Cursor** (phổ biến nhất); Copilot, Gemini, Windsurf dùng cùng nguồn, kiểm tay sau |
| Q2 | Quy trình chi tiết để chung ở `docs/ai-rules/` hay nhét hết vào file của từng agent? | **`docs/ai-rules/`** + file của agent trỏ tới (một bản, dễ cập nhật) |
| Q3 | Có làm hook an toàn cho agent khác không? | **Không** trong 6d; ghi rõ trong README là chỉ Claude Code có hook |

Còn mở: không.

## 8. Kết quả triển khai

_Chưa triển khai._
