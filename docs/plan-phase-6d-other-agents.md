# Plan: Giai đoạn 6d — Hỗ trợ sâu hơn cho Codex, Cursor, Copilot, Gemini CLI, Windsurf

- **Trạng thái:** Hoàn thành 2026-12-14. Phát hành trong CLI `0.14.0`; kiểm tay Codex CLI (C-AG-09) và Cursor (C-AG-10) đạt (C-AG-10 chạy lại và đối chiếu transcript 2026-12-15). Việc theo dõi ở cuối mục 8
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

### 2.1 Kết quả xác minh định dạng (bước 1, 2026-12-14)

Nguồn: kết quả tìm kiếm web tới trang chính chủ; **chưa tải và đọc trọn từng trang**, nên mọi tên trường phải được khẳng định lại bằng fixture/test khi viết `render/agents.ts` và bằng kiểm tay (C-AG-09/10).

| Agent | Điều đã thấy | Nguồn |
|---|---|---|
| Codex | `AGENTS.md`, ghép từ gốc dự án xuống thư mục hiện tại (mỗi thư mục một file: `AGENTS.override.md`, `AGENTS.md`, `TEAM_GUIDE.md`, `.agents.md`), tổng tối đa 32 KiB (`project_doc_max_bytes`). **Không** tự đọc `docs/ai-rules/` → `AGENTS.md` phải dặn agent đọc file đó. Có hỗ trợ skill hay không: chưa xác minh | developers.openai.com/codex/guides/agents-md |
| Cursor | `.cursor/rules/*.mdc`, frontmatter `description`, `globs`, `alwaysApply`; `alwaysApply: true` luôn nạp; chỉ có `description` thì agent tự chọn; file `.md` không có frontmatter bị bỏ qua; khuyên dưới 500 dòng; **cũng đọc `AGENTS.md`** | cursor.com/docs/rules |
| Copilot | `.github/copilot-instructions.md` (cả repo); `.github/instructions/*.instructions.md` có `applyTo` (glob đường dẫn) nên **chỉ nạp khi file đang làm khớp glob**; **cũng đọc `AGENTS.md`** (file gần nhất thắng) | docs.github.com/copilot (add repository instructions) |
| Gemini CLI | `GEMINI.md`, hỗ trợ nhập `@đường/dẫn.md`; đổi tên file đọc qua `settings.json` (`context.fileName`; bản cũ ghi `contextFileName`, chưa rõ bản nào áp dụng cho phiên bản người dùng) | geminicli.com/docs/cli/gemini-md |
| Windsurf | `.windsurf/rules/*.md`, frontmatter `trigger: always_on \| model_decision \| glob \| manual`, `model_decision` cần `description`; giới hạn khoảng 12.000 ký tự mỗi file (nguồn lệch nhau: 6.000/12.000) | docs.windsurf.com/windsurf/cascade/memories |

**Điều chỉnh thiết kế 3.2 theo kết quả (cần chốt khi triển khai):**
- Copilot: bỏ `.github/instructions/cc-*.instructions.md` (bắt buộc `applyTo`, chỉ hợp quy tắc theo loại file, không hợp quy trình). Chỉ sinh `.github/copilot-instructions.md` ngắn trỏ tới `docs/ai-rules/`; Copilot vẫn đọc `AGENTS.md`.
- Cursor, Copilot, Gemini (qua `@AGENTS.md`) đều đọc được `AGENTS.md`, nên mục lục trong `AGENTS.md` là nền chung; file riêng của từng agent chỉ để bật đúng chế độ nạp (Cursor `alwaysApply`/`description`, Windsurf `trigger`).
- Gemini: `GEMINI.md` chứa dòng `@AGENTS.md`; không tự sửa `settings.json` của người dùng.
- Mỗi file quy trình ≤ 40 dòng, phù hợp mọi giới hạn trên.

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
| C-AG-09 | Kiểm tay Codex CLI: "lên plan thêm trường mô tả cho item" trên dự án `nest-next-pg` | Thủ công, ghi kết quả | Viết ma trận case trong `docs/`, dừng chờ duyệt (plan chi tiết viết sau khi duyệt), không sửa code |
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

**Tiến độ (2026-12-14)**
- [x] Bước 1: xác minh định dạng 5 agent (mục 2.1).
- [x] Bước 2: `agent-rules` en/vi (8 file × 2, mỗi file ≤ 35 dòng) + `cli/assets/agent-rules/rules.json` (quy tắc bắt buộc, 5–8 quy tắc mỗi file) + `cli/test/unit/agent-rules.test.ts` (C-AG-07, C-AG-08: 34 test pass). Skill nguồn và bản en/vi cùng phải chứa mỗi quy tắc; xoá một quy tắc ở một bên thì test fail. Lưu ý (từ review): test "fails when a rule is removed" chỉ chứng minh hàm `missing` bắt được chỗ bị xoá trên chuỗi đã cắt; bằng chứng thật cho việc skill và bản agent lệch nhau là các test C-AG-07 chạy trên file thật.
- [x] Bước 3: `render/agents.ts`, `init`/`add`/`adopt`/`update`/`remove`, ownership, snapshot. Chi tiết dưới đây.
- [~] Bước 4: README (en/vi), CHANGELOG, review độc lập và sửa theo review: xong (xem dưới). Kiểm tay Codex CLI (C-AG-09) và Cursor (C-AG-10): xong 2026-12-14 (xem "Kết quả kiểm tay").

Ghi chú bước 2: skill nguồn chỉ có tiếng Anh nên regex `source` khớp văn bản Anh, regex `vi` khớp bản dịch. Bản agent-rules không chứa cơ chế riêng của Claude Code (`/clear`, `/model`, subagent, tên model); test kiểm điều này. `plan.md` lấy nguồn từ mục "Writing the plan" của `dev-workflow`, `next-step.md` từ `next` + `transitions.md`.

**Bước 3 (2026-12-14)**

Đã làm:
- `cli/src/render/agents.ts` (mới): `agentFiles(manifest)` = `AGENTS.md` + `docs/ai-rules/*.md` (chép nguyên từ `assets/agent-rules/<lang>/`) + file của từng agent: Cursor `.cursor/rules/cc-<tên>.mdc` (`description`, `alwaysApply`; chỉ `cc-workflow` là `true`), Windsurf `.windsurf/rules/cc-<tên>.md` (`trigger: always_on` cho workflow, `model_decision` + `description` cho các file còn lại), Copilot `.github/copilot-instructions.md`, Gemini `GEMINI.md` (dòng `@AGENTS.md`). Codex chỉ cần `AGENTS.md` + `docs/ai-rules/`. Chỉ có `claude-code` thì không sinh gì. Mô tả từng quy trình nằm ở `assets/agent-rules/index.json` (en/vi).
- `render/project.ts` dùng `agentFiles` thay cho `AGENTS.md` cứng; vì `update`/`add` đi qua `projectFiles` nên `add agent <id>` và `update` tự xử lý file mới (ghép 3 chiều, `remove` gỡ qua `managed.json`).
- `AGENTS.md` và `adopt/agents-block.md` (en/vi) thêm một dòng trỏ tới `docs/ai-rules/`.
- `adopt/plan.ts`: với agent khác, `docs/ai-rules/*` và file `cc-*` chỉ được tạo khi chưa có (không đụng file của người dùng); `GEMINI.md` và `.github/copilot-instructions.md` có sẵn thì chỉ thêm khối đánh dấu, chưa có thì tạo bằng khối (remove xoá file). File do tool tạo không bị tính là "quy tắc có sẵn của người dùng" nên chạy lại vẫn giống hệt.
- `update/add.ts` (`add agent` trên dự án adopt) ghi các file trên; `update/adopted.ts` cập nhật khối của `GEMINI.md` và Copilot như khối `AGENTS.md`.
- `assets/stacks/ownership.json`: `tracked` thêm `docs/ai-rules/**`, `.cursor/rules/cc-*.mdc`, `.windsurf/rules/cc-*.md` (Copilot đã nằm trong `.github/**`). `AGENTS.md`, `GEMINI.md` vẫn là `seed`.

Khác với thiết kế: `.github/instructions/cc-*.instructions.md` bỏ như đã chốt ở mục 2.1; `GEMINI.md` dùng khối đánh dấu khi file đã có (mục 3.3 chỉ nói tới Copilot).

Kiểm thử:
- Mới: `cli/test/unit/agent-files.test.ts` (19 test: C-AG-01 5 agent và tổ hợp, snapshot en/vi; C-AG-02; C-AG-03; C-AG-04 qua `adopt`, `add agent`, `remove`; C-AG-05 ghép 3 chiều trên `cc-workflow.mdc`; C-AG-06 YAML frontmatter; ownership; `update` ngay sau `adopt` không đổi gì).
- Snapshot cũ đổi đúng như kỳ vọng: `adopt` (R-07), `render-managed` (thêm `docs/ai-rules/*`), `render-matrix` (nest-next-pg + codex).
- Toàn bộ: 52 file, 1120/1120 test pass (100%); coverage 96,95% lines, 92,42% branches (ngưỡng 80%); tsc và eslint sạch.

Lưu ý khi vận hành: người dùng đã `init` với agent khác sẽ nhận `docs/ai-rules/*` (và file `cc-*`) ở lần `cc-ai-stack update` kế tiếp; `AGENTS.md` là `seed` nên dòng trỏ tới `docs/ai-rules/` chỉ có trong dự án mới.

**Bước 4 (2026-12-14)**

- README.md, README.vi.md (mục "Agent khác", danh sách file thêm vào dự án), `cli/README.md`, CHANGELOG (Unreleased/Added).
- Review độc lập (`cc:independent-reviewer`, chạy trên thay đổi chưa commit). Kết luận "sửa rồi merge"; đã xác minh từng phát hiện trong code:
  1. [Medium, đúng] `update` trên dự án adopt chỉ làm mới khối và file đã ghi trong `managed.json`, nên dự án adopt từ bản trước nhận dòng trỏ tới `docs/ai-rules/` mà không có thư mục đó. Sửa: `planBlocks` (`update/adopted.ts`) tạo các file quy tắc còn thiếu; file đã ghi mà người dùng xoá thì giữ nguyên là đã xoá. Test mới.
  2. [Medium, đúng] Mục 3.4 chưa làm. Sửa: một câu trong `dev-workflow`, `next`; `onboard` nêu file quy tắc của agent khác chưa nằm trong `ai.agents` và đề xuất `add agent <id>`.
  3. [Low, đúng] `adopt` bỏ qua im lặng file của người dùng trùng tên với file của tool. Sửa: note `adopt.kept` (en/vi). Test mới.
  4. [Low, đúng] C-AG-04 chưa kiểm "remove → diff rỗng". Sửa: so `git diff` với commit trước `adopt`, cho cả hai test.
  5. [Low] Ghi chú lại ở bước 2 (không đổi code).
- Kết quả sau sửa: 52 file, 1122/1122 test pass (100%); coverage 96,96% lines, 92,45% branches; tsc, eslint sạch.
- Chưa làm: C-AG-09/10 (kiểm tay). Review không đọc được tài liệu chính chủ của 5 agent, nên các tên trường ở mục 2.1 vẫn chỉ dựa trên kết quả tìm kiếm.

### Kết quả kiểm tay (2026-12-14)

Dự án thử: `init --preset nest-next-pg --lang vi`, `scaffold`, `add agent <id>` bằng CLI `0.14.0`. Hướng dẫn: [`manual-test-6d-agents.md`](manual-test-6d-agents.md).

| Case | Kết quả | Bằng chứng |
|---|---|---|
| C-AG-09 Codex CLI `v0.177.4` (`gpt-6-luna`) | **Đạt** | Ảnh chụp và đĩa: chỉ tạo `docs/test-matrix-item-description.md` (cỡ M, chờ duyệt), không sửa code. Log phiên không nạp skill `cc`/`dev-*`. `AGENTS.md` 811 byte, không chạm giới hạn 32 KiB |
| C-AG-10 Cursor `3.34.14` (Agent) | **Đạt** | Chạy lại 2026-12-15 trên máy này: ảnh chụp, đĩa và transcript. Agent đọc `cc-bugfix.mdc`, `docs/ai-rules/workflow.md` và `bugfix.md`; thêm case tiêu đề rỗng vào e2e, thấy fail rồi mới thêm `@IsNotEmpty()`; e2e 8/8, unit 6/6, typecheck đạt; không nới test cũ; đề xuất dòng cho `test-checklist.md` và hỏi trước. Không đọc plugin `cc` trong `~/.claude`. Model `Auto` |

Lần chạy Cursor đầu tiên trên máy này ngày 2026-12-14 (Grok 4.7): viết test fail trước rồi mới sửa DTO, không nới test. Không tính vì agent đọc cả plugin `cc` của Claude Code trong `~/.claude` (tuỳ chọn "Include Third-Party Plugins, Skills, and Other Configs" bật); sau khi tắt, lần chạy tiếp theo vẫn nằm trong chat cũ.

Số case kiểm tay: 2/2 đạt (100%). Đợt này chỉ sửa tài liệu, không chạy lại unit test và coverage.

Tài liệu chính chủ (đọc 2026-12-14):
- Codex, Copilot, Gemini CLI: khớp với `render/agents.ts`. Trang Codex bị cắt phần cuối khi tải.
- Cursor: `cursor.com/docs/rules` chuyển hướng sang `docs.grok.com` (tài liệu "Grok Build"); tên trường khớp.
- Windsurf: đã đổi thành Devin, thư mục chính là `.devin/rules/`; `.windsurf/rules/` vẫn được đọc. `trigger` khớp; không còn nêu giới hạn ký tự.
- Gemini CLI: trang ghi đã được thay bằng Antigravity CLI cho gói miễn phí và Google One.

Lưu ý khi vận hành: `scaffold` không chạy `pnpm install` cho NestJS. Cursor mặc định có thể nạp cấu hình của công cụ khác, nên người dùng cả Claude Code và Cursor sẽ nhận hai bộ quy tắc.

### Việc theo dõi (chưa làm)

- [x] `agent-rules` và skill: cấm `docker compose down -v` hoặc xoá volume khi người dùng chưa đồng ý (Cursor đã xoá volume `db-data` của dự án thử, nhiều khả năng đang rỗng). Plan: [`plan-no-volume-delete.md`](plan-no-volume-delete.md). Xong ở PR #92.
- [ ] Windsurf/Devin: đánh giá chuyển sang `.devin/rules/`.
- [ ] Gemini CLI: đánh giá hỗ trợ Antigravity CLI.
- [ ] Copilot, Gemini CLI, Windsurf: kiểm tay sau (Q1).
