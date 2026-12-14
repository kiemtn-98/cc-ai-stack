# Plan: Giai đoạn 6b — Statusline hiện bước hiện tại + model gợi ý

- **Trạng thái:** Đã triển khai và phát hành trong CLI `0.14.0` (2026-12-14), xem mục 9
- **Ngày tạo:** 2026-12-14
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 6b "Cơ chế", dòng Statusline; mục 7 giai đoạn 6)
- **Liên quan:** hook `SessionStart` (`plugins/cc/hooks/scripts/session-start.mjs`), bảng `plugins/cc/skills/next/references/transitions.md`
- **Cỡ task:** **M** — ít file, nhưng ghi vào `~/.claude/settings.json` của người dùng (cấu hình toàn cục) nên có review độc lập. Ma trận test nằm ở mục 6.

## 1. Mục tiêu

Thanh trạng thái của Claude Code luôn cho biết dự án đang ở bước nào và nên dùng model nào, không cần gõ `/cc:next`:

```
cc · plan-phase-6-auth (Đã duyệt) → triển khai · sonnet ⚠ đang opus · feat/6a-auth
```

```bash
npx cc-ai-stack@latest statusline install      # bật (mặc định cho mọi dự án của bạn)
npx cc-ai-stack@latest statusline uninstall    # gỡ, trả lại cấu hình cũ
```

**Xong khi:**

1. Trong dự án có `.claude-stack/project.yaml`, statusline hiện: tài liệu mới nhất trong `docs/` + trạng thái, bước tiếp theo, model gợi ý, cảnh báo khi model đang dùng khác model gợi ý, nhánh git. Ngôn ngữ theo `ai.lang`.
2. Ngoài dự án cc-ai-stack: chỉ hiện `model · nhánh` (không lỗi, không trống trơn).
3. Chạy nhanh: p95 < 100 ms gồm khởi động Node, không gọi tiến trình `git`, không mạng.
4. `install` không đè statusline người dùng đang có trừ khi `--force`; luôn sao lưu và `uninstall` trả lại đúng bản cũ.
5. Unit test 100% pass, coverage `cli/` giữ mức hiện tại; eval/README/CHANGELOG; phát hành cùng bản kế tiếp qua workflow 4a.

**Ngoài phạm vi:** đổi model tự động (Claude Code không cho script làm), hiện chi phí/token (đã có statusline khác làm), ghép với statusline người dùng đang có (Q3: để sau), Windows `cmd` không có `sh` (xem rủi ro).

## 2. Hiện trạng (đã khảo sát 2026-12-14)

| Chỗ | Hiện trạng |
|---|---|
| Repo | Chưa có code, cấu hình hay commit nào về statusline; chỉ có 2 dòng trong plan tổng |
| `session-start.mjs` (84 dòng) | Đã có `openDocuments(root)` (đọc header `Status`/`Trạng thái`, chỉ 4 KB đầu file, bỏ tài liệu đã xong), `currentBranch()` (gọi `git`), `lib/manifest.mjs` (`findProjectRoot`, `readManifest` → `lang`) |
| `hooks/scripts/run.sh` | Tìm `node` khi IDE khởi động Claude Code không có PATH của nvm/fnm/volta… |
| `transitions.md` | Bảng chuyển bước (nguồn duy nhất), có cột Model; dạng văn bản cho người/AI đọc |
| `cli/src/render/project.ts` | Ghi `.claude/settings.json` của dự án từ template |

**Đã xác minh từ tài liệu Claude Code (code.claude.com/docs, 2026-12-14):**

- Plugin **không** khai báo được `statusLine` (`plugin.json` bỏ key lạ). Chỉ `~/.claude/settings.json` hoặc settings của project.
- `${CLAUDE_PLUGIN_ROOT}` **không** có cho lệnh statusline → không trỏ thẳng vào script trong plugin được (đường dẫn cache có version, đổi mỗi lần cập nhật).
- Script nhận JSON qua stdin: `model.id`, `model.display_name`, `workspace.current_dir`, `workspace.project_dir`, `cwd`, `effort`…; biến môi trường `COLUMNS`.
- Chạy khi bắt đầu phiên, sau mỗi tin nhắn của assistant, sau `/compact`, khi đổi chế độ; debounce 300 ms, lần chạy mới huỷ lần đang chạy. Có `refreshInterval`, `padding`.
- Settings của project **ghi đè** settings của user → đặt `statusLine` trong `.claude/settings.json` của dự án sẽ đè statusline riêng của từng thành viên.

**Chưa xác minh (kiểm ở bước 1 của M1):** thư mục làm việc khi chạy lệnh statusline; `CLAUDE_PROJECT_DIR` có được đặt không; script chậm/exit ≠ 0 thì Claude Code hiện gì.

## 3. Thiết kế

### 3.1 Cách cài — phương án

| Phương án | Ưu | Nhược | Kết luận |
|---|---|---|---|
| **A. Cài ở mức user:** CLI chép script vào `~/.claude/cc-ai-stack/statusline/` và ghi `statusLine` vào `~/.claude/settings.json` (đường dẫn tuyệt đối) | Một lần cho mọi dự án; không đụng repo; không đè cấu hình của đồng đội; chỉ dùng tính năng có tài liệu | Sửa cấu hình toàn cục → phải xem trước, sao lưu, gỡ được | **Chọn** (mặc định) |
| A'. Như A nhưng ghi vào `.claude/settings.local.json` của một dự án (`--project`) | Chỉ ảnh hưởng một dự án, không commit | Phải bật lại cho từng dự án | Có, dưới dạng cờ `--project` |
| B. `statusLine` trong `.claude/settings.json` của dự án (commit) | Cả nhóm có ngay | Đè statusline riêng của mọi người; cần đường dẫn tương đối (cwd chưa chắc) | Loại |
| C. Launcher đọc `~/.claude/plugins/installed_plugins.json` để tìm script trong plugin | Logic chỉ nằm ở plugin | Dựa vào file nội bộ không có tài liệu, dễ vỡ khi Claude Code đổi | Loại |
| D. Lệnh `npx cc-ai-stack statusline render` | Không cần chép file | `npx` mất hàng trăm ms tới vài giây mỗi lần, chạy sau mỗi tin nhắn | Loại |

### 3.2 Mã nguồn và nơi chạy

- Nguồn duy nhất trong plugin: `plugins/cc/statusline/statusline.mjs` + dùng chung `plugins/cc/hooks/scripts/lib/` (tách `openDocuments`, `readHead`, `readBranch` từ `session-start.mjs` sang `lib/project.mjs`; `session-start.mjs` dùng lại, hành vi không đổi).
- Build CLI (`tsup` bước copy) đóng gói `statusline.mjs`, `lib/*.mjs`, `run.sh` vào `cli/assets/statusline/`. Test so byte với bản trong plugin để hai nơi không lệch.
- `install` chép vào `~/.claude/cc-ai-stack/statusline/` kèm file `VERSION`; lệnh trong settings: `sh "<home>/.claude/cc-ai-stack/statusline/run.sh" statusline.mjs` (dùng lại cách tìm `node` của `run.sh`).
- Cập nhật: chạy lại `statusline install` (ghi đè bản cũ của tool, settings giữ nguyên). `update` trong dự án **không** đụng tới (đây là cấu hình cá nhân).

### 3.3 Nội dung hiển thị

Các phần, cách nhau `·`, cắt bớt theo `COLUMNS` (bỏ dần từ phải: nhánh → tên tài liệu rút gọn):

1. `cc` — chỉ trong dự án cc-ai-stack.
2. Tài liệu đang làm: file mới sửa nhất trong `docs/` (prd, architecture, adr, infra, adoption-report, backlog, plan-*, test-matrix-*) **kể cả đã duyệt**, kèm trạng thái rút gọn.
3. `→ <bước tiếp theo> · <model>`: tra bảng ở 3.4.
4. `⚠ đang <model>` khi `model.id` trong stdin khác model gợi ý (so theo họ: opus/sonnet/haiku/fable).
5. Nhánh: đọc thẳng `.git/HEAD` (hỗ trợ worktree: `.git` là file `gitdir:`), không gọi `git`.
6. Có `.claude-stack/pending/` không rỗng → thay phần 3 bằng `→ giải xung đột update/add · sonnet`.

Ngoài dự án cc-ai-stack: `<model.display_name> · <nhánh>`.

### 3.4 Bảng tra bước → model

Statusline chỉ là gợi ý nhanh; `/cc:next` vẫn là nơi suy luận đầy đủ. Bảng tra rút từ `transitions.md`, lưu ở `plugins/cc/statusline/steps.json`:

| Tài liệu | Trạng thái | Bước tiếp | Model |
|---|---|---|---|
| `adoption-report` | nháp / đã duyệt | duyệt báo cáo / backlog | opus / opus |
| `prd` | nháp / đã duyệt | duyệt yêu cầu / kiến trúc | opus / opus |
| `adr/*`, `architecture` | nháp / đã duyệt | duyệt quyết định / infra | opus / opus |
| `infra` | nháp / đã duyệt | duyệt hạ tầng / scaffold | opus / sonnet |
| `backlog` | nháp / đã duyệt / đã đồng bộ | duyệt / tạo issue / task đầu | opus / sonnet / opus |
| `test-matrix-*` | nháp | duyệt ma trận | opus |
| `plan-*` | nháp / đã duyệt / đã triển khai | duyệt plan / triển khai / review + PR | opus / sonnet / sonnet |
| (không có tài liệu nào) | | `/cc:next` | — |

Test đối chiếu: mỗi dòng của `steps.json` phải khớp lệnh và model của một dòng trong `transitions.md` (đọc bảng markdown trong test) → sửa `transitions.md` mà quên `steps.json` thì test fail.

### 3.5 Lệnh CLI `statusline`

| Lệnh | Việc |
|---|---|
| `statusline install [--project] [--force] [--dry-run] [--yes]` | In đường dẫn + diff của settings → hỏi → sao lưu settings vào `~/.claude/cc-ai-stack/backup/settings-<thời gian>.json` → chép script → ghi `statusLine` (giữ mọi key khác, giữ thứ tự và thụt lề). Đã có `statusLine` khác → dừng, in lệnh hiện có, gợi ý `--force` |
| `statusline uninstall [--project]` | Chỉ gỡ nếu `statusLine` còn là của tool; khôi phục `statusLine` cũ từ bản sao lưu (nếu có); xoá thư mục script |
| `statusline status` | In: đã cài chưa, phạm vi, version script so với CLI, `node` tìm thấy ở đâu |
| `doctor` | Thêm một dòng trạng thái statusline (không bắt buộc) |

`init`/`adopt`: màn kết thúc in một dòng gợi ý `npx cc-ai-stack statusline install` (không tự cài, vì sửa cấu hình toàn cục).

### 3.6 Skill và tài liệu

- `next/SKILL.md`: một câu nhắc statusline là gợi ý nhanh, `/cc:next` là bản đầy đủ.
- `transitions.md`: chú thích đầu bảng "sửa cột Model thì sửa `statusline/steps.json`".
- Plan tổng mục 6b: dòng Statusline trỏ tới plan này.
- README hai bản (mục "Statusline"), CHANGELOG.

## 4. Mốc triển khai

| Bước | Việc | Ước lượng |
|---|---|---|
| 1 | Thử nhanh trên máy: cwd của lệnh statusline, `CLAUDE_PROJECT_DIR`, hành vi khi script chậm/lỗi, đo thời gian `node` khởi động. Ghi kết quả vào mục 2 | 0,25 ngày |
| 2 | Tách `lib/project.mjs`, viết `statusline.mjs` + `steps.json`; test đơn vị + test đối chiếu `transitions.md`; `session-start` vẫn xanh | 0,5 ngày |
| 3 | Lệnh `statusline install/uninstall/status`, đóng gói asset, test integration với `HOME` tạm | 0,5 ngày |
| 4 | Gợi ý ở `init`/`adopt`/`doctor`, skill, README, CHANGELOG; **review độc lập**; round 2–3 | 0,5 ngày |

Tổng ≈ **1,75 ngày**, một PR. Không phụ thuộc 6a, làm trước hay sau đều được.

## 5. Kiểm thử (3 round)

| Round | Việc |
|---|---|
| 1 — Unit/integration | Ma trận mục 6 (Vitest cho CLI, `node:test` cho script như hook hiện có) |
| 2 — Claude in Chrome | Không có giao diện web → thay bằng chạy thật trong Claude Code: cài, mở dự án mẫu, đổi model, chuyển nhánh, sửa header plan, xem thanh trạng thái cập nhật |
| 3 — Playwright MCP | Không áp dụng (không có web). Thay bằng đo hiệu năng: 200 lần chạy liên tiếp trên dự án có 50 file `docs/`, ghi p50/p95 |

## 6. Ma trận test

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-SL-01 | Dự án có plan nháp mới nhất | Unit | `plan-x (Nháp) → duyệt plan · opus` |
| C-SL-02 | Plan đã duyệt, đang dùng opus | Unit | `→ triển khai · sonnet ⚠ đang opus` |
| C-SL-03 | Model đang dùng trùng gợi ý | Unit | Không có `⚠` |
| C-SL-04 | Nhiều tài liệu: chọn file sửa mới nhất; header template chưa điền (`|`) bị bỏ | Unit | Đúng file |
| C-SL-05 | Không có tài liệu nào | Unit | `→ /cc:next` |
| C-SL-06 | `.claude-stack/pending/` có file | Unit | Bước "giải xung đột" thắng |
| C-SL-07 | `ai.lang: en` và `vi` | Unit | Nhãn đúng ngôn ngữ; trạng thái tiếng Việt có dấu (NFC) |
| C-SL-08 | Ngoài dự án cc-ai-stack | Unit | `model · nhánh` |
| C-SL-09 | Nhánh: repo thường, detached HEAD, worktree (`.git` là file), không phải repo | Unit | Tên nhánh / sha ngắn / đúng / bỏ phần nhánh |
| C-SL-10 | `COLUMNS` = 40, 80, 200; tên tài liệu rất dài | Unit | Không vượt bề rộng, bỏ phần theo thứ tự 3.3 |
| C-SL-11 | stdin rỗng / JSON hỏng / thiếu `model` | Unit | Vẫn in được phần còn lại, exit 0 |
| C-SL-12 | Manifest hỏng, `docs/` không đọc được | Unit | Không ném lỗi, in tối thiểu |
| C-SL-13 | `steps.json` khớp `transitions.md` | Unit | Mỗi dòng có lệnh + model trùng |
| C-SL-14 | Hiệu năng: 50 tài liệu | Bench | p95 < 100 ms |
| C-SLI-01 | `install` khi chưa có `statusLine` | Integration (`HOME` tạm) | Ghi đúng, giữ key khác, có bản sao lưu |
| C-SLI-02 | `install` khi đã có `statusLine` khác | Integration | Dừng, không ghi; `--force` thì ghi và lưu bản cũ |
| C-SLI-03 | `install` lần 2 | Integration | Không diff settings; script được cập nhật |
| C-SLI-04 | `uninstall` sau `install --force` | Integration | `statusLine` cũ được khôi phục đúng byte |
| C-SLI-05 | `uninstall` khi `statusLine` đã bị người dùng đổi | Integration | Không gỡ, báo lý do |
| C-SLI-06 | `--project` | Integration | Ghi `.claude/settings.local.json`, không đụng `~/.claude/settings.json` |
| C-SLI-07 | `--dry-run` | Integration | Không ghi file nào |
| C-SLI-08 | `settings.json` có comment/JSON hỏng | Integration | Dừng, không ghi đè |
| C-SLI-09 | Asset trong CLI trùng byte với plugin | Unit | Có |
| C-SLI-10 | `session-start` sau khi tách `lib/` | Unit (test hook hiện có) | Không đổi kết quả |
| C-SLI-11 | Eval: "bật statusline", "statusline đang báo sai bước" | A6 | Gợi ý `npx cc-ai-stack statusline install` / `/cc:next`, không sửa tay `~/.claude/settings.json` |

## 7. Rủi ro và rollback

| Rủi ro | Giảm thiểu |
|---|---|
| Làm hỏng `~/.claude/settings.json` | Đọc → kiểm JSON → ghi file tạm → rename; sao lưu trước; JSON hỏng thì dừng (C-SLI-08) |
| Đè statusline người dùng đang thích | Mặc định từ chối, `--force` mới đè, `uninstall` khôi phục |
| Gợi ý sai bước (header không chuẩn) | Chỉ là gợi ý ngắn, luôn có `/cc:next`; test đối chiếu bảng |
| Script chậm làm thanh trạng thái lag | Không gọi `git`, chỉ đọc 4 KB đầu mỗi file, giới hạn số file đọc (50 mới nhất theo mtime) |
| Script cũ sau khi nâng CLI | `statusline status` báo lệch version; README hướng dẫn chạy lại `install` |
| Windows không có `sh` | Ghi rõ là chưa hỗ trợ trong README; `install` trên win32 dùng `node "<path>"` trực tiếp (không có bước tìm node) |

**Rollback:** `npx cc-ai-stack statusline uninstall`, hoặc chép lại bản sao lưu trong `~/.claude/cc-ai-stack/backup/`. Thay đổi code chỉ thêm mới + tách lib, revert PR là đủ.

## 8. Quyết định (đã chốt 2026-12-14)

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Phạm vi mặc định khi `install`? | **Mức user** (`~/.claude/settings.json`), `--project` cho một dự án |
| Q2 | `init`/`adopt` có tự cài không? | **Không**, chỉ in gợi ý một dòng (vì sửa cấu hình toàn cục) |
| Q3 | Khi đã có statusline khác: từ chối hay ghép (chạy lệnh cũ rồi nối thêm phần cc)? | **Từ chối + `--force`** cho v1; ghép để sau nếu có người cần |
| Q4 | Có hiện cảnh báo `⚠ đang <model>` không? | **Có** — đây là giá trị chính so với hook `SessionStart` |
| Q5 | Ngoài dự án cc-ai-stack hiện gì? | **`model · nhánh`** |
| Q6 | Lệnh riêng `statusline` hay `add statusline`? | **Lệnh riêng** — `add` dành cho module của dự án (manifest, nhánh git); statusline là cấu hình cá nhân |

Còn mở: không.

## 9. Kết quả triển khai

Nhánh `feat/6b-statusline`, chưa commit/PR.

**Đã làm**
- `plugins/cc/hooks/scripts/lib/project.mjs` (tách từ `session-start.mjs`: đọc header, danh sách tài liệu, nhánh git đọc thẳng `.git/HEAD`, `pending`); `session-start` dùng lại, hành vi không đổi.
- `plugins/cc/statusline/statusline.mjs` + `steps.json` (mỗi dòng có `from` trỏ tới một dòng của `transitions.md`, test đối chiếu lệnh + model).
- CLI `statusline install|uninstall|status` (`cli/src/commands/statusline.ts`): `--project`, `--force`, `--dry-run`, `--yes`; sao lưu, ghi nguyên tử, giữ symlink và mode, từ chối JSON hỏng/comment, trả lại statusline cũ (đúng byte nếu file chưa bị sửa sau đó). `doctor` thêm dòng tuỳ chọn; `init`/`adopt` in gợi ý `Tip`.
- Build: `tsup` chép script vào `cli/assets/statusline/` (gitignore, test so byte với plugin).
- Skill `next`, chú thích `transitions.md`, README en/vi, CHANGELOG, 2 eval (`next-statusline-enable`, `next-statusline-wrong-step`).
- Review độc lập (subagent): sửa 5 điểm (symlink, mất bản ghi bản cũ, restore đúng byte, copy script nguyên tử, `--project` ở thư mục con) và siết C-SL-12.

**Lệch so với thiết kế**
- Script cài theo bố cục giống plugin: `~/.claude/cc-ai-stack/statusline/{statusline,hooks/scripts}/…`, lệnh `sh …/hooks/scripts/run.sh ../../statusline/statusline.mjs`. Lý do: không phải sửa file khi chép, test so byte được.
- Thêm file `~/.claude/cc-ai-stack/statusline-state.json` lưu statusline cũ để `uninstall` trả lại.
- Bước 1 (cwd, `CLAUDE_PROJECT_DIR`, hành vi khi script lỗi): chỉ kiểm chứng gián tiếp qua lần thử thật ở Round 2, không ghi riêng từng điểm; script lấy thư mục từ `workspace.project_dir` → `current_dir` → `cwd` → `process.cwd()` nên không phụ thuộc.

**Kiểm thử**
- Round 1: CLI Vitest 1065/1065 pass (100%), coverage lines 98,31%, branches 92,21% (ngưỡng 80/80); `statusline.ts` ~97% lines. Hook `node --test` 320/320 pass; release 25/25; `validate` pass; typecheck + lint sạch.
- Ma trận: C-SL-01…14 và C-SLI-01…10 có test (C-SLI-04b thêm byte-exact). C-SLI-11 (eval) mới viết, **chưa chạy**.
- Round 2 (chạy trong Claude Code thật, không có web nên thay cho Claude in Chrome): người dùng tự thử trên dự án mẫu với `install --project` và xác nhận thanh trạng thái hiện đúng (model, cảnh báo `⚠`, trạng thái tài liệu, nhánh, bề rộng). Chưa có bản ghi chi tiết từng bước.
- Round 3 (đo hiệu năng, 200 lần, dự án 50 file `docs/`): spawn `node` trực tiếp p50 24 ms / p95 26 ms; qua `sh run.sh` p50 29 ms / p95 32 ms (< 100 ms).

**Chưa test / chưa xử lý (từ review, mức thấp)**: `doctor` chỉ kiểm phạm vi user; lệnh tự viết bọc script của tool bị coi là của tool; độ rộng tính theo code unit (emoji, CJK); repo reftable hiện nhánh `.invalid`; trên Windows regex `\/` ở `documentFiles` không khớp (lỗi có sẵn của `session-start`), nên bản Windows chỉ hiện `cc · → /cc:next`; `readFileSync(0)` không có timeout khi chạy tay trên TTY.

**Lưu ý vận hành**: cài là cấu hình cá nhân, `update` không đụng tới; sau khi nâng CLI chạy lại `statusline install`. Test CLI cần Node ≥ 24.15 hoặc 26 (shell mặc định ở đây là 24.12 nên một số test `add` fail nếu không đổi PATH).
