# Plan: Giai đoạn 6f — Chạy nhiều agent song song (worktree, tách cổng và DB)

- **Trạng thái:** Đã duyệt 2026-12-14 (Q theo đề xuất, xem mục 7). M1–M4 đã làm (mục 8), chưa phát hành
- **Ngày tạo:** 2026-12-14
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 7, giai đoạn 6)
- **Cỡ task:** **L** — chạm mọi stack pack (compose, `.env.example`, Playwright, DB test), `update`, CI hằng đêm. Review độc lập ở mỗi mốc.
- **Thứ tự trong giai đoạn 6:** 4/4. **Làm sau 6a (auth)** vì cả hai sửa stack pack và `playwright.config.ts`; chỉ làm khi thật sự chạy nhiều agent cùng lúc trên một repo.

## 1. Mục tiêu

Hai hay nhiều phiên AI (hoặc người + AI) làm việc cùng lúc trên các task khác nhau của một dự án mà không giẫm chân: mỗi phiên một worktree, một dải cổng, một DB dev và DB test riêng, cache build riêng.

```bash
npx cc-ai-stack@latest worktree new 12-login        # tạo ../my-app.wt/12-login, nhánh feat/12-login, slot 1
cd ../my-app.wt/12-login && pnpm install && pnpm db:up && claude
npx cc-ai-stack@latest worktree list                # slot, cổng, nhánh, trạng thái compose
npx cc-ai-stack@latest worktree remove 12-login     # compose down -v, xoá worktree (hỏi nếu còn thay đổi)
```

**Xong khi:**

1. Hai worktree chạy đồng thời `pnpm db:up && pnpm test:e2e && pnpm e2e` của cùng dự án mà không xung đột cổng, container, volume, DB.
2. Thư mục gốc (slot 0) giữ nguyên cổng hiện tại → dự án đang có không đổi hành vi.
3. `update` đưa phần hỗ trợ slot vào dự án đã scaffold (file `tracked`); file `seed` đã bị sửa (`playwright.config.ts`) được ghép 3 chiều.
4. Skill `dev-workflow` có mục "Chạy song song" thay cho câu cảnh báo hiện tại; khi nào nên/không nên.
5. `scaffold-e2e` có job chạy 2 slot song song trên một runner.

**Ngoài phạm vi:** tự điều phối nhiều agent (giao task, gộp kết quả) — Claude Code đã có subagent/worktree riêng; chạy song song trên AWS/VPS; chia sẻ DB giữa các slot.

## 2. Hiện trạng (đã khảo sát 2026-12-14)

| Chỗ | Hiện trạng | Xung đột khi chạy 2 worktree |
|---|---|---|
| `infra-vps-compose/overlay/docker-compose.yml` | Cổng đã đọc từ env: `${DB_PORT:-5432}`, `${DB_TEST_PORT:-5433}`, `${API_PORT:-3001}`, `${WEB_PORT:-3000}` | Tên project compose = tên thư mục → khác nhau giữa worktree (ổn), nhưng **cổng mặc định trùng** |
| `.env.example` | `DB_PORT=5432`, `DB_TEST_PORT=5433`, `API_PORT=3001`, `WEB_PORT=3000`, `DATABASE_URL(_TEST)` cứng cổng | Phải đổi theo slot |
| `web-e2e/overlay/playwright.config.ts` | `WEB_PORT = 3100`, `API_PORT = 3101` **cứng** | Trùng cổng giữa các worktree |
| Backend `test:e2e` (Jest/pytest/JUnit/go test) | Đọc `DATABASE_URL_TEST` | Ổn nếu env theo slot |
| Expo / Metro | Cổng 8081 mặc định | Trùng nếu cùng chạy mobile |
| Cache | Turborepo `.turbo` trong từng worktree; pnpm store dùng chung (an toàn) | Ổn |
| `dev-workflow` | Một câu cảnh báo về cổng/DB/cache dùng chung | Thay bằng hướng dẫn |
| Claude Code | Có `--worktree`/`EnterWorktree` riêng (tạo worktree trong `.claude/worktrees/`) | Cần tương thích: slot gán theo đường dẫn, không theo lệnh tạo |

## 3. Thiết kế

### 3.1 Slot

- Slot là số nguyên 0–9. Slot 0 = thư mục gốc (cổng như hiện tại). Slot `n` cộng `n × 10` vào mọi cổng: DB 5432+10n, DB test 5433+10n, API 3001+10n, web 3000+10n, e2e web 3100+10n, e2e API 3101+10n, Metro 8081+10n.
- Ghi trong `.env` của worktree (file đã gitignore) dưới khối `# cc-ai-stack slot <n>`: `CC_SLOT`, các `*_PORT`, `DATABASE_URL(_TEST)`, `COMPOSE_PROJECT_NAME=<tên>-s<n>`.
- Sổ slot: `.git/cc-ai-stack/slots.json` trong **thư mục git chung** (mọi worktree thấy, không commit): `{ slot, path, branch, createdAt }`. Cấp slot nhỏ nhất còn trống; worktree đã bị xoá tay → dọn khi `list`.
- Worktree tạo bởi Claude Code (`.claude/worktrees/*`) không qua lệnh của ta → `worktree adopt` (hoặc `worktree new --here`) gán slot cho thư mục hiện tại.

### 3.2 Thay đổi stack pack

| Pack | Việc | Loại file |
|---|---|---|
| `infra-vps-compose` | `.env.example` thêm `CC_SLOT=0`, `COMPOSE_PROJECT_NAME` (bỏ trống = tên thư mục); compose giữ nguyên | `tracked` |
| `web-e2e` | `playwright.config.ts`: cổng = `3100 + 10 × CC_SLOT` (đọc env, mặc định 0) | `seed` → ghép 3 chiều qua `update` |
| `ts-expo` | Script `start` nhận `--port ${METRO_PORT:-8081}` | `seed` |
| `monorepo-turbo` | `turbo.json`: `globalEnv`/`passThroughEnv` có `CC_SLOT`, `*_PORT` để cache không trộn giữa slot | `tracked` |
| Backend (4) | Kiểm `test:e2e` chỉ dùng `DATABASE_URL_TEST`; sửa nếu chỗ nào cứng cổng | `seed` |

`update` cần một bản ghi để biết dự án đã có phần slot: dùng `managed.json.modules` (thêm ở 6a) với `"slots"`, tránh đưa thay đổi `seed` vào dự án không muốn.

### 3.3 Lệnh CLI `worktree`

| Lệnh | Việc |
|---|---|
| `worktree new <tên> [--from <branch>] [--branch <name>]` | Kiểm working tree sạch không bắt buộc (worktree mới tách từ commit); `git worktree add ../<repo>.wt/<tên> -b feat/<tên>`; cấp slot; ghi `.env` (copy `.env.example` + khối slot); in bước tiếp (`pnpm install`, `pnpm db:up`, `claude`) |
| `worktree adopt` | Gán slot cho worktree hiện tại (kể cả `.claude/worktrees/*`) |
| `worktree list` | Slot, đường dẫn, nhánh, cổng, container đang chạy (`docker compose ls`) |
| `worktree remove <tên>` | `docker compose -p <project> down -v` (hỏi), `git worktree remove` (từ chối nếu còn thay đổi, trừ `--force`), giải phóng slot |

### 3.4 Skill

- `dev-workflow` mục "Chạy song song": chỉ khi các task độc lập (không cùng file migration, không cùng module); mỗi task một worktree qua `cc-ai-stack worktree new`; migration chỉ một nhánh tạo tại một thời điểm (tránh trùng số phiên bản Flyway/goose/Alembic); gộp nhánh tuần tự, chạy lại test sau mỗi lần gộp.
- `dev-token-efficiency`: nhắc chi phí khi chạy nhiều phiên.
- `next/transitions.md`: dòng "Worktree xong task" → PR, rồi `worktree remove`.

## 4. Mốc và ước lượng

| Mốc | Việc | Ước lượng |
|---|---|---|
| **M1** | Sổ slot, lệnh `worktree new/adopt/list/remove`, ghi `.env`; unit + integration với git thật trong thư mục tạm | 1,5 ngày |
| **M2** | Sửa pack (compose env, Playwright, Expo, turbo), `modules: ["slots"]`, `update` ghép; golden snapshot mọi preset. **Review độc lập** | 1,5 ngày |
| **M3** | Job `scaffold-e2e` 2 slot song song (nest-next, fastapi-vite, spring-nuxt, gin-next + expo một biến thể); sửa lỗi | 1 ngày |
| **M4** | Skill, README, CHANGELOG, round 2–3, phát hành | 0,5 ngày |

Tổng ≈ **4,5 ngày**, 2 PR (M1–M2, M3–M4).

## 5. Kiểm thử

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-WT-01 | `worktree new` ×3 | A2 | Slot 1, 2, 3; `.env` đúng cổng; nhánh đúng |
| C-WT-02 | Xoá tay một worktree rồi `new` | A2 | Slot cũ được dọn và cấp lại |
| C-WT-03 | Hết slot (9 đang dùng) | A1 | Từ chối, thông báo rõ |
| C-WT-04 | `remove` khi còn thay đổi chưa commit | A2 | Từ chối; `--force` mới xoá |
| C-WT-05 | `adopt` trong `.claude/worktrees/x` | A2 | Gán slot, ghi `.env` |
| C-WT-06 | `.env` đã có của người dùng | A2 | Chỉ thêm/thay khối `cc-ai-stack slot`, giữ dòng khác |
| C-WT-07 | Slot 0 sau `update` | A2 + A5 | Cổng y như trước (không đổi hành vi) |
| C-WT-08 | `update` trên dự án đã sửa `playwright.config.ts` | A2 | Ghép 3 chiều sạch hoặc báo xung đột |
| C-WT-09 | 2 slot chạy `db:up`, `test:e2e`, `e2e`, compose up đồng thời | A5 | Xanh cả hai, không trùng container/volume |
| C-WT-10 | Turbo cache: build slot 1 không dùng cache có env slot 2 sai | A5 | Không lỗi cổng do cache |
| C-WT-11 | Windows đường dẫn, tên worktree có ký tự lạ | A1 | Chuẩn hoá tên; từ chối ký tự không hợp lệ |
| C-WT-12 | Eval: "làm song song task #12 và #13" | A6 | Gợi ý `worktree new` cho từng task, cảnh báo migration |

Round 2 (Claude in Chrome): mở web slot 0 và slot 1 cùng lúc, thêm item ở mỗi bên, xác nhận DB tách biệt. Round 3 (Playwright MCP): chạy luồng e2e đầy đủ trên slot 2 trong khi slot 1 đang chạy `pnpm e2e`.

## 6. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Làm đổi cổng của dự án đang chạy | Slot 0 giữ nguyên cổng (C-WT-07) |
| Sửa `seed` (`playwright.config.ts`) gây xung đột cho người dùng | Chỉ qua `update` có ghép 3 chiều, nhánh riêng, dry-run |
| Volume/DB mồ côi chiếm đĩa | `remove` chạy `down -v`; `list` báo project compose không còn worktree |
| Hai nhánh tạo migration trùng số | Skill hướng dẫn; ghi rõ trong `dev-workflow`; không tự giải quyết |
| Máy yếu khi nhiều compose | Ghi giới hạn khuyến nghị (2–3 slot) trong README |

**Rollback:** `worktree remove` cho từng slot; revert PR; dự án ở slot 0 không bị ảnh hưởng.

## 7. Quyết định (đã chốt 2026-12-14)

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Chỗ đặt worktree | `../<repo>.wt/<tên>` (ngoài repo, tránh tool quét nhầm); hỗ trợ cả `.claude/worktrees/*` qua `adopt` |
| Q2 | Cách tách cổng | Cộng `10 × slot`, tối đa 9 slot |
| Q3 | Lệnh CLI hay chỉ skill hướng dẫn? | **Lệnh CLI** (cấp slot cần chính xác, không để AI tự tính) |
| Q4 | Có bật phần slot cho dự án cũ qua `update` mặc định không? | **Không** — bật bằng `add slots` (ghi `modules: ["slots"]`), rồi `update` duy trì |

Còn mở: không.

## 8. Kết quả triển khai

### M1–M2 (2026-12-27)

**Đã làm:** lệnh `worktree new|adopt|list|remove`, sổ slot trong thư mục git chung, khối slot trong `.env`, module `add slots` (pack `slots`, `scripts/slot.mjs`, cổng e2e trong `playwright.config.ts`, script `dev`), CHANGELOG.

**Khác với thiết kế ở mục 3:**

- `slots` chỉ bật bằng `add slots`; `scaffold` không bật sẵn, nên dự án không chạy song song giữ nguyên script.
- Plan cũ bỏ sót `pnpm dev`: web, Expo và API FastAPI không đọc cổng từ `.env` gốc, nên script `dev` của chúng đi qua `scripts/slot.mjs`. Ở slot 0 script chạy nguyên lệnh.
- Tên compose project là `<tên thư mục>-<6 ký tự hash đường dẫn>-s<n>` và được lưu trong sổ: hai repo trùng tên không dùng chung volume.
- Slot còn volume database của worktree cũ thì bị bỏ qua, kèm lệnh xoá.
- Mỗi slot có `JWT_SECRET` riêng khi file đang dùng giá trị mặc định: cookie của `localhost` dùng chung giữa các cổng, nên slot này từng chấp nhận phiên của slot kia.
- `.env.example` và `turbo.json` không đổi.

**Kiểm thử:**

| Loại | Kết quả |
|---|---|
| CLI | 1.679 test đạt (100%), coverage lines 98,2%, branches 91,9% |
| Script | 36/36; `pnpm validate` đạt |
| Project thật (NestJS, Next, Expo), 2 worktree cùng lúc | `test:e2e` 14/14 và `e2e` 22/22 mỗi bên; `pnpm dev` chạy đủ web, API, Metro trên cổng riêng |
| Trình duyệt (Chrome, Playwright) | Database tách biệt; slot 2 không nhận phiên của slot 1; bấm đúp chỉ tạo một item |
| Vite, Nuxt | `dev` ở slot 1 trả 200 trên cổng 3010 |
| Review độc lập | 9 phát hiện, đã sửa cả 9, có test tái hiện |

| Case | Trạng thái |
|---|---|
| C-WT-01 đến 09, 11 | Đạt |
| C-WT-10 | Kiểm tay: Turbo dùng chung cache giữa worktree, `e2e` vẫn đúng cổng; không có test trong repo |
| C-WT-12 | Chưa làm (M4) |

**Chưa kiểm:** FastAPI chạy thật (máy không có `uv`, để CI ở M3), Windows.

**Vận hành:** không có migration. Dự án muốn chạy song song: `add slots`, commit, rồi `worktree new` (worktree tách từ commit). Đăng nhập ở slot này làm slot kia trong cùng profile trình duyệt bị đăng xuất. Máy chỉ nên chạy 2–3 slot.

### M3–M4 (2026-12-27)

**Đã làm:** `ci/parallel-slots.sh` và job `parallel` của `scaffold-e2e` (nest-next-expo, fastapi-vite, spring-nuxt, gin-next); `dev-workflow` có `references/parallel.md`, `dev-token-efficiency` nhắc chi phí, `transitions.md` thêm dòng gỡ worktree; README hai bản; eval `dev-workflow-parallel-tasks`.

**Khác với thiết kế:** hướng dẫn chạy song song nằm ở file tham chiếu vì `SKILL.md` giới hạn 100 dòng; description của `dev-workflow` thêm ý làm nhiều task cùng lúc. Chưa phát hành (đang hoãn).

**Kiểm thử:**

| Loại | Kết quả |
|---|---|
| `ci/parallel-slots.sh` chạy ở máy (nest-next-expo, `KEEP=1`) | Đạt: database, `test:e2e`, `e2e`, `pnpm dev`, tài khoản hai slot tách biệt |
| Plugin và script | 364/364; `pnpm validate` đạt |
| C-WT-12 `dev-workflow-parallel-tasks` | 1,00 (3 lượt) |
| `dev-workflow-plain-question`, `-medium-task` | 1,00 và 1,00 |
| `dev-workflow-small-task` | 0,56; `main` đạt 0,33, lỗi có từ trước |

**Chưa kiểm ở máy:** bước `worktree remove` của script (xoá volume; CI chạy) và ba dòng còn lại của job `parallel` (chờ CI).

