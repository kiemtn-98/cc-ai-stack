# cc-ai-stack

Tiếng Việt · [English](README.md)

> **Trạng thái: 1.0.** Chưa chạy thật: deploy `prod` lên VPS riêng với chứng chỉ do Caddy cấp, AWS, build trên EAS, app Expo bản build (đã thử bằng Expo Go trên Android và iPhone), và Windows; CI kiểm script VPS và AWS bằng server giả lập. Hiện dùng được: CLI (`init`, `adopt`, `detect`, `remove`, `scaffold`, `update`, `add`, `backlog sync`, `worktree`, `statusline`, `doctor`) và plugin `cc` (`/cc:kickoff`, `/cc:onboard`,
> `/cc:discovery`, `/cc:architecture`, `/cc:scaffold`, `/cc:backlog`, `/cc:next`, `/cc:dev-*`) cùng hook an toàn. Mọi mục ghi _(planned)_ là thiết kế mục tiêu,
> chưa có (xem [`docs/plan-claude-stack-ai.md`](docs/plan-claude-stack-ai.md)).

Bộ **skill, workflow, sub-agent và template dự án** để vận hành dự án phần mềm với AI coding agent
(trước hết là [Claude Code](https://claude.com/claude-code)), từ ý tưởng tới production:

```
Khám phá yêu cầu → Kiến trúc & infra → Dựng base code → Backlog → Plan → Code → Test → Review → Deploy
```

- **Một lệnh** để tạo dự án mới, có câu hỏi về stack, hạ tầng, quản lý task.
- **Một lệnh** để tích hợp vào dự án đang có, không đụng vào code ứng dụng.
- **Gợi ý bước tiếp theo** sau mỗi bước: dùng model nào, khi nào `/clear`, chạy lệnh gì.
- **Cổng duyệt của con người** ở các quyết định quan trọng (yêu cầu, kiến trúc, plan, deploy production).
- **Song ngữ** (Tiếng Việt / English) cho CLI, template và tài liệu.

## Yêu cầu

| Công cụ | Dùng cho |
|---|---|
| Node.js ≥ 20.12 (`scaffold` và dự án sinh ra: 22.22.3+, 24.15+ hoặc 26+), pnpm qua `corepack enable` | CLI, stack TypeScript |
| Git | mọi thứ |
| [Claude Code](https://docs.claude.com/en/docs/claude-code) | các bước AI (lệnh `/cc:*`) |
| GitHub CLI `gh` (đã đăng nhập) | tạo repo, issue, PR |
| Docker + Docker Compose | DB local, test, deploy (stack T1) |
| [uv](https://docs.astral.sh/uv/) 0.13.13+ | Chỉ dự án FastAPI; `uv` tự tải Python |
| JDK 25 (ví dụ [Temurin](https://adoptium.net/)) | Chỉ dự án Spring Boot; Maven đi kèm dự án (`mvnw`) |
| [Go](https://go.dev/doc/install) 1.27.5+ | Chỉ dự án Gin; `go mod tidy` chạy lúc scaffold và cần mạng |

Chạy `npx cc-ai-stack doctor` để kiểm tra.

## Bắt đầu nhanh

### Dự án mới

```bash
npx cc-ai-stack@latest init my-app          # trả lời câu hỏi (stack, hạ tầng, task, ngôn ngữ…)
cd my-app
claude                                       # trong Claude Code:
/cc:kickoff                                  # PRD → kiến trúc (ADR) → infra → dựng base code → backlog
```

Không tương tác: `npx cc-ai-stack init my-app --preset nest-next-pg --yes`

`npm create cc-ai-stack@latest my-app` làm giống `init`; tuỳ chọn đặt sau `--`.

### Dự án đang có

```bash
cd existing-repo
npx cc-ai-stack@latest adopt --dry-run       # xem trước sẽ thêm gì
npx cc-ai-stack@latest adopt                 # làm trên nhánh chore/adopt-cc-ai-stack
claude
/cc:onboard                                  # tuỳ chọn: kiến trúc hiện trạng, baseline test, báo cáo lỗ hổng
```

`adopt` không ghi đè file của bạn: chỉ thêm một khối có đánh dấu vào `CLAUDE.md` / `AGENTS.md`, ghép
`.claude/settings.json`, và ghi mọi thứ vào `.claude-stack/managed.json` để `cc-ai-stack remove` gỡ được.
Cần git repo có working tree sạch; `adopt` commit trên nhánh riêng và không bao giờ push. Nếu bạn commit
`.claude/settings.json`, mỗi người trong team sẽ được hỏi tin cậy marketplace ở lần đầu mở `claude`.

### Cập nhật dự án, hoặc thêm phần mới sau này

```bash
npx cc-ai-stack@latest update --dry-run      # bản mới của CI, script deploy và các file tool quản lý
npx cc-ai-stack@latest add                   # liệt kê các module
npx cc-ai-stack@latest add auth self-jwt     # hoặc: add sentry | add mobile expo | add agent codex | add dependency-bot renovate | add deploy aws-ecs | add i18n vi
```

Cả hai cần working tree git sạch, làm trên nhánh riêng, ghép chỗ bạn đã sửa (để dấu xung đột và exit code `2`
khi chồng lấn) và không commit gì. File không ghép được thì giữ nguyên, bản mới nằm trong
`.claude-stack/pending/` để bạn tự ghép. `update` không đụng tới code và `package.json` của bạn; `add sentry` và
`add mobile expo` cần dự án tạo bằng `scaffold`, và chỉ đổi những gì module cần. Có từ 0.10.0.
Target AWS (0.11.0) chưa chạy trên tài khoản AWS thật: hãy thử trên sandbox trước (`docs/aws-sandbox-checklist.md`). `add deploy aws-ecs` (từ 0.11.0) chỉ chạy khi `infra.target` là `none` hoặc `auto`; dự án đang deploy lên VPS không bị chuyển. Sau `update`, chạy `terraform plan` ở từng môi trường trước khi `apply`: đổi module Terraform có thể thay thế tài nguyên như database. `infra/terraform/envs/**` là của bạn và không bao giờ bị ghi đè.

### File dự án tự giữ

Nếu bạn đã viết lại một file tool quản lý (ví dụ `deploy.yml` cho loại runner khác), mỗi lần tool sửa đúng đoạn đó là một xung đột. Khai báo file trong `.claude-stack/project.yaml` thì `update` và `add` không ghi vào nữa:

```yaml
update:
  keep: [.github/workflows/deploy.yml]     # đường dẫn chính xác, không nhận mẫu
```

Khi tool có bản mới của file đó, `update` báo một lần và đặt bản mới vào `.claude-stack/pending/`, rồi im lặng tới lần đổi tiếp theo (git cũng có một bản, ở `.claude-stack/base/`). **Hãy đọc bản mới: trong đó có thể có bản vá an toàn mà bạn phải tự đưa vào.** Bỏ file khỏi danh sách thì các bản đã báo không được đề xuất lại; `update` ghép tiếp từ bản cuối cùng. Khi `add` cần sửa file thuộc danh sách, bạn phải ghép tay thì module mới chạy đủ. Ở dự án adopt, `CLAUDE.md`, `AGENTS.md` hoặc `.claude/settings.json` thuộc danh sách được nhắc ở mọi lần chạy khi còn khác bản của tool. CLI 0.14.x trở về trước từ chối manifest có trường này.

### Môi trường không deploy từ GitHub

`infra.envs` trong `.claude-stack/project.yaml` là danh sách môi trường dự án có. Nếu một môi trường do người deploy bằng tay, thường là `prod`, hãy khai báo những môi trường GitHub được deploy ở `infra.pipelineEnvs`:

```yaml
infra:
  envs: [dev, prod]
  pipelineEnvs: [dev]     # bỏ trống: mọi môi trường trong envs
```

Khi đó `scaffold` và `update` ghi `deploy.yml` không có tag `v*`, lựa chọn `prod` hay công tắc `PROD_DEPLOY`, và runbook chỉ hướng dẫn deploy `prod` bằng tay. `CLAUDE.md` và Terraform vẫn theo `envs`. Nếu trước đây từng deploy `prod` từ GitHub thì xoá luôn biến `PROD_DEPLOY` cùng secret và variable của `prod` ở đó: chạy trên commit hoặc tag cũ thì vẫn dùng workflow của commit đó. Dự án mà `envs` không có `prod` thì được các file như vậy mà không cần khai báo. CLI 0.14.x trở về trước từ chối manifest có trường này.

### Đăng nhập

Với `auth: self-jwt` (mặc định của mọi preset) `scaffold` dựng sẵn đăng nhập, và `add auth self-jwt` thêm vào dự án đã scaffold mà chưa có: đăng ký, đăng nhập, làm mới phiên, đăng xuất trên NestJS, FastAPI, Spring Boot và Gin; màn hình cho Next.js, React, Vue, Nuxt và Expo; mật khẩu băm Argon2id, cookie HttpOnly (app gửi Bearer token), giới hạn số lần thử và test trình duyệt tự đăng nhập. API không khởi động khi thiếu `JWT_SECRET`: trên VPS thêm vào `.env` trước lần deploy đầu; trên AWS Terraform tạo sẵn, nên `apply` trước bản phát hành đầu. `add` từ chối dự án đã tự làm xác thực hoặc được scaffold bằng 0.14.2 trở về trước. Chưa có: quên mật khẩu, xác minh email, OAuth, phân quyền theo vai trò, 2FA. Giới hạn số lần thử nằm trong bộ nhớ của một tiến trình API.

### Màn hình của app Expo

App có bộ component riêng (`src/components/ui`, viết bằng `StyleSheet`), màu sáng và tối trong `src/theme.ts`, màn lỗi, màn 404 và hàm `api()` giới hạn 15 giây. Khi `frontend.forms` khác `none` (kể cả khi web là Vue hay Nuxt), form dùng React Hook Form với zod và cùng schema với web; bundle Android tăng khoảng 0,9 MB (chưa nén). Skill `ui` dùng được cho các màn này. Chưa chạy trên thiết bị hay máy ảo.

### Tải file

Đặt `data.storage: local-volume` trước khi `scaffold`, kèm đăng nhập: tải lên, xem danh sách, tải về và xoá, riêng tư theo tài khoản. PNG, JPEG, WebP và PDF, kiểm bằng byte đầu file; mặc định 10 MB mỗi file và 500 MB mỗi tài khoản (`FILES_MAX_BYTES`, `FILES_QUOTA_BYTES`). Dựng được cho NestJS, FastAPI, Spring Boot và Gin với Next.js, React, Vue và Nuxt; chưa có trong app Expo, chưa hỗ trợ S3 và không có `add storage`. Trên VPS file nằm ở volume `files-data`, backup hằng ngày chép từng file mới, đã mã hoá, tới `BACKUP_REMOTE`; không đặt biến này thì file không được sao lưu.

### Ngôn ngữ của app

`init` hỏi app dùng ngôn ngữ nào: tiếng Việt, tiếng Anh hoặc cả hai, và ngôn ngữ mặc định (không chọn: tiếng Anh như trước). Giá trị ghi vào trường `i18n` của manifest. Khi có ngôn ngữ khác tiếng Anh, `scaffold` thêm thư viện dịch của từng stack (`next-intl`, `use-intl`, `vue-i18n`, `@nuxtjs/i18n`; Expo dùng `use-intl` với `expo-localization`) và đặt toàn bộ chữ trong `src/i18n` của mỗi app. Có hai ngôn ngữ thì web có nút đổi; Next.js và Nuxt phục vụ ngôn ngữ còn lại dưới `/en` hoặc `/vi`. App mobile theo ngôn ngữ của máy; có hai ngôn ngữ thì thêm nút trên header để chọn và nhớ lựa chọn (chưa thử trên điện thoại). Số nhiều, ngày và số của app Expo chưa được chạy trên thiết bị hay máy ảo. `update` không thêm ngôn ngữ vào dự án đã có; `add i18n` thì có.

`add i18n vi` thêm tiếng Việt cạnh tiếng Anh vào dự án đã scaffold (kèm app Expo nếu có). Với Next.js, route của bạn được chuyển vào `app/[locale]/`; dự án có route group, parallel route hoặc proxy riêng thì bị từ chối. Tiếng Anh vẫn là mặc định nên địa chỉ không đổi. Khoá bạn tự thêm vào `en.json` được chép sang `vi.json` bằng tiếng Anh và liệt kê để bạn dịch; chữ viết thẳng trong màn của bạn được giữ nguyên.

### Chỉ dùng plugin (không cần CLI)

```
/plugin marketplace add kiemtn-98/cc-ai-stack
/plugin install cc@cc-ai-stack
```

### Plugin chất lượng (tuỳ chọn)

`cc-quality` tách riêng để ai không cần thì không tốn context. Có hai skill chỉ đọc: `security-audit` (thư viện, secret, review code theo OWASP, báo cáo trong `docs/`) và `web-quality` (axe và Lighthouse trên frontend đang chạy). Cả hai không sửa code.

```
/plugin install cc-quality@cc-ai-stack
```

## Lệnh CLI

| Lệnh | Việc |
|---|---|
| `init [dir]` | Hỏi → ghi `.claude-stack/project.yaml`, `CLAUDE.md`, `AGENTS.md`, `.claude/`, `docs/` → `git init`; plugin được khai báo trong `.claude/settings.json` |
| `init --preset <name> \| --config <file> \| --yes \| --lang vi\|en` | Không tương tác / preset / ngôn ngữ |
| `adopt [dir]` | Tích hợp vào repo có sẵn. Cờ: `--level 0\|1\|2`, `--dry-run`, `--yes`, `--no-branch` |
| `detect [dir]` | In stack nhận diện được kèm bằng chứng, không ghi gì |
| `scaffold [--dry-run]` | Sinh base code cho stack khuyên dùng bằng generator đã ghim version và overlay đã kiểm thử |
| `backlog sync [--apply] [--repo owner/name]` | Tạo label, milestone và issue trên GitHub từ `docs/backlog.md` đã duyệt. Mặc định chạy thử; ghi số issue ngược vào file nên chạy lần hai không tạo trùng |
| `metrics [--since] [--until] [--json] [--repo owner/name]` | Số liệu task, PR và bug lấy từ GitHub, mặc định 90 ngày gần nhất: task theo cỡ và thời gian chu kỳ, thời gian review, tỉ lệ PR sửa lỗi, bug quay lại, bug sửa có kèm test, sự cố. Chỉ đọc, cần `gh`; không có số theo người, không gửi đi đâu. Chỗ quy ước của dự án không ghi lại thì báo là không đủ dữ liệu |
| `doctor` | Kiểm tra công cụ và đăng nhập cần thiết |
| `add [module] [id]` | Thêm đăng nhập, Sentry, app Expo, agent khác, dependency bot, target AWS, slot cổng hoặc tiếng Việt vào dự án đã có; không có module thì liệt kê. Cờ: `--dir`, `--dry-run`, `--yes`, `--no-branch` |
| `update [dir]` | Đưa file do tool quản lý lên version này, giữ chỗ bạn đã sửa. Cờ: `--dry-run`, `--yes`, `--no-branch` |
| `worktree <new\|adopt\|list\|remove> [tên]` | Chạy nhiều phiên cùng lúc, mỗi phiên một git worktree có cổng và database riêng (xem [Chạy song song](#chạy-song-song)). Cờ: `--from`, `--branch`, `--force`, `--yes` |
| `statusline <install\|uninstall\|status>` | Hiện bước hiện tại và model gợi ý trên thanh trạng thái Claude Code (xem [Statusline](#statusline)). Cờ: `--project`, `--force`, `--dry-run`, `--yes` |
| `remove` | Gỡ mọi thứ cc-ai-stack đã thêm (hỏi với file bạn đã sửa) |

Preset: `nest-next-pg` (NestJS + Next.js + PostgreSQL/Prisma), `nest-react-pg` (NestJS + React/Vite + PostgreSQL/Prisma), `nest-nuxt-pg` và `nest-vue-pg` (`nest-react-pg` dùng Nuxt hoặc Vue + Vite), `fastapi-next-pg` (FastAPI + Next.js + PostgreSQL/SQLAlchemy), `spring-next-pg` (Spring Boot + Next.js + PostgreSQL/JPA + Flyway, cần JDK 25), `gin-next-pg` (Gin + Next.js + PostgreSQL/GORM + goose, cần Go 1.27.5), `nest-next-expo-pg` (`nest-next-pg` thêm app Expo ở `apps/mobile`), `nest-next-aws` (`nest-next-pg` deploy lên AWS ECS Fargate bằng Terraform).

## Lệnh trong Claude Code (`/cc:*`)

| Lệnh | Bước | Model gợi ý |
|---|---|---|
| `/cc:next` | "Giờ làm gì?" — đọc trạng thái dự án, in bước tiếp theo | bất kỳ |
| `/cc:kickoff` | Điều phối dự án mới: yêu cầu → kiến trúc → infra → base code → backlog | opus |
| `/cc:onboard` | Dự án có sẵn: kiến trúc hiện trạng, ADR-0000, baseline test, báo cáo | opus |
| `/cc:discovery` | Ý tưởng → `docs/prd.md` + câu hỏi mở | opus |
| `/cc:architecture` | PRD → phương án, ADR, sơ đồ C4 | opus |
| `/cc:infra` | Môi trường, secret, pipeline deploy, backup, chi phí trong `docs/infra.md`, được agent `infra-reviewer` soát | opus |
| `/cc:scaffold` | Generator chính chủ + overlay đã kiểm thử (lint, test, Docker, CI) | sonnet |
| `/cc:backlog` | Epic và task cỡ S/M/L kèm tiêu chí chấp nhận trong `docs/backlog.md`; sau khi bạn duyệt và xác nhận thì tạo GitHub issue | opus |
| `/cc:dev-workflow` | Quy trình cho từng task: xác định cỡ, chuyển sang các bước dưới | opus |
| `/cc:dev-test-matrix` | Ma trận case + điểm mơ hồ, chờ bạn duyệt | opus |
| `/cc:dev-implement` | Viết test trước, implement đến khi xanh, test thăm dò trình duyệt | sonnet |
| `/cc:ui` | Màn hình web và Expo bằng component và màu của dự án, đủ mọi trạng thái | sonnet |
| `/cc:dev-review` | Review độc lập, chỉ đọc (sub-agent) | sonnet (sub-agent dùng opus) |
| `/cc:dev-bugfix` | Test tái hiện (fail) → sửa → ghi lại loại case bị sót | sonnet |
| `/cc:dev-deploy` | Deploy an toàn dev → (staging) → prod, có cổng xác nhận | sonnet |
| `/cc:incident` | Sự cố production đang xảy ra: mức độ, khảo sát chỉ đọc, cách giảm thiệt hại (xác nhận từng thao tác), nhật ký trong `docs/incidents/` | opus |
| `/cc:postmortem` | Postmortem không đổ lỗi trong `docs/postmortems/`; sau khi duyệt, việc cần làm đi vào backlog, test và checklist | opus |
| `/cc:dev-project-setup` | Tạo "Hồ sơ dự án" trong `CLAUDE.md` | sonnet |
| `/cc:dev-token-efficiency` | Giữ context và chi phí thấp khi phiên dài | bất kỳ |

Skill cũng tự kích hoạt bằng câu nói tự nhiên (tiếng Việt hoặc tiếng Anh), ví dụ "lên plan cho REQ này", "fix giúp lỗi này".

Tuỳ chọn, cho màn hình web: skill shadcn/ui chính thức (`pnpm dlx skills add shadcn/ui`) và MCP server (`pnpm dlx shadcn@latest mcp init --client claude`); riêng landing page có `/plugin install frontend-design@claude-plugins-official` của Anthropic.

## Luồng làm việc và gợi ý bước tiếp theo

Mỗi bước kết thúc bằng khối như sau:

```
── Bước tiếp theo ─────────────────────────────
✔ Xong:     Plan đã duyệt → docs/plan-login.md
→ Tiếp:     Implement theo plan
  Model:    /model sonnet
  Session:  /clear  (plan + ma trận đã lưu trong docs/)
  Lệnh:     /cc:dev-implement docs/plan-login.md
  Đọc lại:  docs/plan-login.md, docs/test-matrix-login.md
───────────────────────────────────────────────
```

| Vừa xong | Tiếp theo | Model | `/clear`? |
|---|---|---|---|
| `init` / `adopt` | `/cc:kickoff` / `/cc:onboard` | opus | phiên mới |
| PRD đã duyệt | `/cc:architecture` | opus | có |
| Kiến trúc đã duyệt | `/cc:infra` | opus | có |
| Hạ tầng đã duyệt | `/cc:scaffold` | sonnet | có |
| Base code chạy, CI xanh | `/cc:backlog` | opus | có |
| Backlog đã sync | `/cc:dev-workflow #<issue>` | opus | có |
| Ma trận + plan đã duyệt | `/cc:dev-implement` | **sonnet** | **có** |
| Implement xong, test xanh | `/cc:dev-review` → PR | sonnet | không |
| PR đã merge | `/cc:dev-deploy` | sonnet | có |
| Deploy xong | `/cc:next` (task kế tiếp) | opus | có |

Nguyên tắc: **opus** cho việc cần suy luận, quyết định (yêu cầu, kiến trúc, plan, review); **sonnet** cho việc làm theo
plan đã rõ. **`/clear` khi kết quả của bước đã lưu trong `docs/`**, và đổi model cùng lúc.

## Những gì được thêm vào dự án

```
.claude-stack/project.yaml     # manifest stack — nguồn sự thật cho mọi skill
.claude-stack/managed.json     # file/khối do cc-ai-stack quản lý (cho update/remove)
CLAUDE.md                      # quy tắc dự án + "Hồ sơ dự án" (khối cc-ai-stack có đánh dấu)
AGENTS.md                      # quy tắc chung cho Codex, Cursor, Gemini CLI, Copilot… (chỉ khi dùng agent khác)
docs/ai-rules/                 # quy trình cho các agent đó: workflow, test-matrix, plan, implement, bugfix, review, deploy, next-step
.cursor/rules/cc-*.mdc         # Cursor: trỏ tới docs/ai-rules/ (workflow luôn bật, còn lại chọn theo mô tả)
.windsurf/rules/cc-*.md        # Windsurf: tương tự, với trigger always_on / model_decision
.github/copilot-instructions.md  # Copilot: trỏ tới AGENTS.md và docs/ai-rules/
GEMINI.md                      # Gemini CLI: nhập AGENTS.md
.claude/settings.json          # bật plugin ở phạm vi project (xem mục Hook bên dưới)
.claude/test-checklist.md      # các loại case từng bị bỏ sót
.github/                       # PR template, issue form (task, bug), cấu hình Dependabot/Renovate (dự án GitHub)
docs/                          # prd.md, adr/, architecture.md, plan-*.md, test-matrix-*.md, runbook.md
```

### Agent khác

Khi có Codex, Cursor, Copilot, Gemini CLI hoặc Windsurf trong danh sách agent, quy trình cốt lõi (cổng duyệt, test trước, ma trận case, test tái hiện trước khi sửa bug, cổng xác nhận khi deploy) được viết một lần trong `docs/ai-rules/`, và mỗi agent nhận một file nhỏ để đọc các quy tắc đó. Chỉ Claude Code có skill `cc` và đầy đủ hook an toàn; agent khác làm theo quy tắc bằng ngôn ngữ tự nhiên ("lên plan cho X" sẽ viết `docs/plan-x.md` và ma trận rồi chờ duyệt). `add agent <id>` thêm các file vào dự án đã có, `update` giữ chúng mới (sửa đổi của bạn được ghép), và với dự án adopt thì file quy tắc của bạn không bị đổi (`GEMINI.md` và `.github/copilot-instructions.md` chỉ được thêm một khối đánh dấu). Các định dạng này đổi nhanh; chúng được đối chiếu với tài liệu của từng hãng ngày 2026-12-14.

Codex và Cursor còn có lớp chặn lệnh trong `scripts/agent-guard/`, đăng ký ở `.codex/hooks.json` hoặc `.cursor/hooks.json`. Lớp này dùng chung logic với guard của Claude Code, nhưng **chặn hẳn** ở chỗ Claude Code sẽ hỏi: Codex không hỗ trợ hỏi từ hook, còn Cursor được báo là đang lỗi. Khi thật sự cần thì bạn tự chạy lệnh trong terminal. Lệnh đụng `.env` không bị kiểm. Cần lưu ý:

- Codex chỉ chạy hook của dự án sau khi bạn duyệt bằng `/hooks`, và phải duyệt lại khi hook đổi.
- Hook cần Node. Thiếu Node hoặc thiếu `scripts/agent-guard/` thì lệnh chạy không được kiểm: đây là lớp nhắc, không phải ranh giới bảo mật.
- Tắt bằng `CC_AI_STACK_GUARD=off` trong môi trường của app (viết trước lệnh thì không có tác dụng).
- Đã có `hooks.json` của bạn thì tự thêm mục mẫu bên dưới vào.
- Định dạng được đọc ngày 2026-12-28 (Codex từ tài liệu chính thức, Cursor từ mô tả của bên thứ ba) và **chưa thử trên agent thật**.

`.codex/hooks.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "sh -c 'd=$PWD; while [ -n \"$d\" ]; do f=\"$d/scripts/agent-guard/run.sh\"; [ -f \"$f\" ] && exec sh \"$f\" codex.mjs; d=${d%/*}; done'",
            "timeout": 10,
            "statusMessage": "Checking the command"
          }
        ]
      }
    ]
  }
}
```

`.cursor/hooks.json`:

```json
{
  "version": 1,
  "hooks": {
    "beforeShellExecution": [{ "command": "sh -c 'd=$PWD; while [ -n \"$d\" ]; do f=\"$d/scripts/agent-guard/run.sh\"; [ -f \"$f\" ] && exec sh \"$f\" cursor.mjs; d=${d%/*}; done'" }]
  }
}
```

## Hook

Plugin `cc` có ba hook (cần Node ≥ 20). Hook dùng `node` trong `PATH`, nếu không có thì tìm trong nvm, fnm, Volta, asdf, mise, `/usr/local/bin` và Homebrew, vì IDE hay launcher trên desktop thường mở Claude Code mà không có `PATH` của shell. Không tìm thấy thì hook chỉ báo lỗi không chặn, **kể cả guard**.

| Hook | Chạy ở đâu | Làm gì |
|---|---|---|
| Guard | mọi dự án | Chặn `rm -r` nhắm vào `/` hoặc thư mục home, force push lên `main`/`master`/nhánh mặc định, và tool đọc/ghi file `.env*` (`.env.example` và tương tự được phép). Hỏi trước lệnh shell đọc hoặc ghi `.env*`, và trước các lệnh phá dữ liệu: `docker compose down -v` cùng các lệnh xoá volume khác, `prisma migrate reset` / `db push --force-reset`, `DROP DATABASE`/`DROP SCHEMA`/`TRUNCATE` qua `psql`, `git reset --hard`, `git clean -f`, `git checkout -- .`, `git restore .`. Database trên `localhost`/`db-test` có tên kết thúc `_test` được reset không cần hỏi. |
| Format | dự án có `.claude-stack/project.yaml` | Format file vừa sửa bằng Prettier hoặc Biome của chính dự án (không đụng Markdown). Bật sau `init`, tắt sau `adopt`; ghi đè bằng `ai.hooks.format: true` hoặc `false`. |
| Nhắc đầu phiên | như trên | Ba dòng khi mở phiên: nhánh, tài liệu đang dở, `/cc:next`. |

Guard chỉ là lớp nhắc nhở best-effort, **không phải ranh giới bảo mật**. Tắt bằng `"env": { "CC_AI_STACK_GUARD": "off" }`
trong `.claude/settings.local.json`.

## Statusline

```bash
npx cc-ai-stack@latest statusline install     # cho mọi dự án của bạn (~/.claude/settings.json)
npx cc-ai-stack@latest statusline uninstall   # gỡ; statusline bạn có trước đó được trả lại
```

```
cc · plan-phase-6-auth (Đã duyệt) → triển khai · sonnet ⚠ đang opus · feat/6a-auth
```

Hiện tài liệu mới nhất trong `docs/` kèm trạng thái, bước tiếp theo, model phù hợp, cảnh báo khi bạn đang dùng model khác, và nhánh git. Đây chỉ là gợi ý nhanh đọc từ header tài liệu; `/cc:next` vẫn là câu trả lời đầy đủ. Ngoài dự án cc-ai-stack chỉ hiện `model · nhánh`. `install` từ chối đè statusline bạn đang có (`--force` thì đè, sau khi sao lưu), `--project` chỉ áp dụng cho một dự án (`.claude/settings.local.json`), `statusline status` kiểm tra nó chạy được. Đây là cấu hình cá nhân nên `update` không đụng tới: sau khi nâng CLI hãy chạy lại `install` để cập nhật script. Trên Windows cần `node` trong PATH của Claude Code.

## Chạy song song

Với dự án do `scaffold` tạo, nhiều phiên (hoặc bạn và một agent) làm các task khác nhau cùng lúc được.

```bash
npx cc-ai-stack@latest add slots                 # một lần cho mỗi dự án, rồi commit
npx cc-ai-stack@latest worktree new 12-login     # ../my-app.wt/12-login, nhánh feat/12-login, slot 1
cd ../my-app.wt/12-login && pnpm install && pnpm db:up && claude
npx cc-ai-stack@latest worktree list             # slot, cổng, nhánh, container
npx cc-ai-stack@latest worktree remove 12-login  # hỏi lại, rồi xoá container, volume database và thư mục
```

Thư mục gốc là slot 0, giữ nguyên cổng. Slot `n` (1 đến 9) cộng `n × 10` vào mỗi cổng: web 3000, API 3001, database 5432 và 5433, test trình duyệt 3100 và 3101, Metro 8081. Slot được ghi vào `.env` của worktree, kèm compose project và khoá ký token riêng. `worktree adopt` cấp slot cho worktree do công cụ khác tạo, ví dụ của Claude Code.

- Chỉ làm song song các task độc lập, và mỗi lúc chỉ một task tạo migration.
- Trình duyệt dùng chung cookie của `localhost` giữa các cổng: đăng nhập ở slot này thì slot kia bị đăng xuất. Cần cả hai thì dùng profile trình duyệt thứ hai.
- Một máy chỉ nên chạy 2–3 slot.
- Chưa thử trên Windows.

## Stack hỗ trợ

Hiện chỉ T1 có overlay đã kiểm thử. Tài liệu tham chiếu cho T2 là _(planned)_; T2 và T3 dựng theo cách AI dẫn dắt.

| Mức | Ý nghĩa | Ví dụ |
|---|---|---|
| **T1** ★ | Overlay + preset đã kiểm thử, CI chạy thử scaffold hằng đêm | Mọi stack T1 đều có thể kèm đăng nhập (`self-jwt`) và tiếng Việt, tiếng Anh. Python: FastAPI, PostgreSQL/SQLAlchemy + Alembic, pytest. Java 25: Spring Boot, PostgreSQL/JPA + Flyway, JUnit, Maven. Go 1.27: Gin, PostgreSQL/GORM + goose, go test, staticcheck. TypeScript: NestJS, Next.js, React + Vite, Nuxt, Vue + Vite, PostgreSQL/Prisma, pnpm + Turborepo, Docker Compose trên VPS (Caddy, GHCR, script deploy và rollback, tài khoản database riêng cho API, backup hằng ngày được mã hoá khi chép ra ngoài server, workflow deploy trên GitHub Actions), AWS ECS Fargate + RDS bằng Terraform (workflow deploy OIDC, snapshot trước mỗi lần migrate, script rollback; đã kiểm chứng không cần tài khoản AWS, chưa chạy trên tài khoản thật), GitHub Actions, Expo (React Native) đi cùng web, có workflow build EAS chạy tay, Sentry (API, web và mobile) |
| **T2** (beta) | Có tài liệu tham chiếu cho skill; overlay đang làm | Echo/chi, Fastify/Hono, Drizzle, AWS Lambda, Pulumi |
| **T3** (AI dẫn dắt) | Chọn được; dựng bằng generator chính chủ | Django, ASP.NET Core, Laravel, Rails, Rust/Axum, Angular, SvelteKit, Flutter, Kubernetes, Cloud Run, Vercel, … |

## Cấu trúc repo

```
cli/                 # gói npm cc-ai-stack
  src/               # init, adopt, detect, remove, scaffold, update, add, worktree, backlog, statusline, doctor
  assets/            # stack pack, preset, template dự án (vi/en)
plugins/cc/          # plugin Claude Code: skills và agents
  evals/             # eval hành vi cho skill
plugins/cc-quality/  # plugin tuỳ chọn: security-audit, web-quality
ci/                  # test end-to-end dự án sinh ra: chạy, nâng cấp, deploy lên VPS giả, Terraform, AWS
packages/            # create-cc-ai-stack, tên thay thế cho `npm create`
scripts/             # validate.sh, validate.py, stacks-check.mjs, script phát hành
docs/                # plan còn mở, việc còn lại, hướng dẫn
```

## Phát triển

```bash
pnpm install && pnpm lint && pnpm test    # CLI
pnpm test:hooks                            # test hook của plugin
python3 -m unittest discover -s scripts   # test cho validator
./scripts/validate.sh                      # cấu trúc skill/plugin, link, quét secret (cần gitleaks)
claude --plugin-dir plugins/cc             # chạy thử plugin từ bản đang sửa
```

Chiến lược kiểm thử (unit → integration → scaffold E2E hằng đêm → eval skill) nằm ở
[`docs/plan-claude-stack-ai.md`](docs/plan-claude-stack-ai.md) mục 8b.

## Lộ trình

- [x] Giai đoạn 0 — nền móng repo, plugin `cc` với các skill `dev-*` hiện có, `/cc:next`
- [x] Giai đoạn 1 — CLI `init`, các skill kickoff, stack pack T1
- [x] Giai đoạn 1b — CLI `adopt` / `detect` / `remove`, `/cc:onboard`
- [x] Giai đoạn 2 — backlog → GitHub Issues, template GitHub, hook an toàn
- [x] Giai đoạn 3 — `/cc:infra`, pipeline deploy VPS thật, plugin `cc-quality`, luật guard chống mất dữ liệu, eval cho mọi skill (Sentry và thêm stack chuyển sang giai đoạn 3b)
- [x] Giai đoạn 3b — FastAPI lên T1, Sentry (server thật mới chạy môi trường `dev` của một dự án)
- [x] Giai đoạn 3c — Expo lên T1 (phát hành ở 0.8.0; chưa build thử trên EAS)
- [x] Giai đoạn 3d — Vue + Vite và Nuxt lên T1 (từ 0.9.0)
- [ ] Giai đoạn 5a — AWS ECS Fargate + Terraform là target đã kiểm thử (code xong; chưa chạy thử trên tài khoản AWS thật)
- [x] Giai đoạn 5b — Spring Boot là stack đã kiểm thử (từ 0.12.0)
- [x] Giai đoạn 5c — Go với Gin, GORM và goose là stack đã kiểm thử (từ 0.13.0)
- [x] Giai đoạn 4a/4b — phát hành qua GitHub Actions, `add`/`update`
- [x] Giai đoạn 6 — statusline, `incident` / `postmortem`, agent khác, đăng nhập, chạy song song, giao diện web và mobile, quy ước backend, hai ngôn ngữ (0.14.0 và 0.15.0)
- [x] Tải file, danh sách tự cập nhật, `add i18n` và lớp chặn lệnh cho Codex, Cursor (1.1.0)
- [ ] Còn mở: số liệu sử dụng, và các phần chưa chạy thật ghi ở mục Trạng thái

## Giấy phép

[MIT](LICENSE)
