# Hướng dẫn tạo dự án mới bằng cc-ai-stack

Viết ngày 2026-12-15, cập nhật 2026-12-27 theo CLI `0.15.0`. Ví dụ dùng tên dự án `my-app`.

## 0. Chọn cách làm

| | Cách A: AI dẫn từ ý tưởng | Cách B: có base code ngay |
|---|---|---|
| Khi nào dùng | Sản phẩm mới, chưa rõ yêu cầu và kiến trúc | Đã rõ stack, muốn code luôn |
| Lệnh chính | `init` → `/cc:kickoff` | `init --preset` → `scaffold` |
| Có PRD, ADR, backlog | Có | Không, thêm sau nếu cần |

Chỉ chọn **một** cách. Ở cách A, `/cc:kickoff` tự dựng base code, bạn không cần chạy `scaffold`.

## 1. Chuẩn bị máy (làm một lần)

| Công cụ | Phiên bản | Cần cho |
|---|---|---|
| Node.js | 22.22.3+, 24.15+ hoặc 26+ | CLI và dự án sinh ra |
| pnpm | `corepack enable` | stack TypeScript |
| Git | bất kỳ | mọi thứ |
| Claude Code | bản mới | các lệnh `/cc:*` |
| Docker + Compose | bất kỳ bản gần đây | database local, deploy |
| `gh` (đã `gh auth login`) | | tạo repo, issue, PR |

Theo backend bạn chọn thì cần thêm: FastAPI cần `uv` 0.13.13+, Spring Boot cần JDK 25, Gin cần Go 1.27.5+.

Kiểm tra:

```bash
npx cc-ai-stack@latest doctor
```

Nếu máy đã cài plugin `cc` từ trước, cập nhật nó để có quy tắc mới nhất:

```bash
claude plugin marketplace update cc-ai-stack
claude plugin update cc@cc-ai-stack
```

> **Về phiên bản:** quy tắc "không tự xoá volume Docker" có từ `0.14.1`. Kiểm tra bản mới nhất trên npm bằng `npm view cc-ai-stack version`. Dự án tạo bằng bản cũ hơn lấy quy tắc này bằng `npx cc-ai-stack@latest update`.
>
> Từ `0.15.0`, dự án cũ deploy lên VPS phải thêm `API_DB_PASSWORD` vào `.env` của server trước lần deploy kế tiếp, còn dự án AWS phải `terraform apply`; xem hai mục "Security" trong CHANGELOG.
>
> Từ `0.14.2`, file `.env` trên mỗi server phải có `DEPLOY_ENV=dev` (hoặc `staging`, `prod`), và `prod` chỉ tự deploy từ GitHub khi biến repository `PROD_DEPLOY` là `github` (chỉ đặt khi `prod` có required reviewer).

Tuỳ chọn, hiện bước đang làm trên thanh trạng thái của Claude Code:

```bash
npx cc-ai-stack@latest statusline install
```

## 2. Chọn stack

| Preset | Backend + Frontend + DB |
|---|---|
| `nest-next-pg` | NestJS + Next.js + PostgreSQL/Prisma |
| `nest-react-pg` | NestJS + React (Vite) + PostgreSQL/Prisma |
| `nest-nuxt-pg` / `nest-vue-pg` | NestJS + Nuxt / Vue (Vite) |
| `nest-next-expo-pg` | `nest-next-pg` thêm app mobile Expo |
| `nest-next-aws` | `nest-next-pg` deploy lên AWS ECS (chưa chạy thử trên tài khoản AWS thật) |
| `fastapi-next-pg` | FastAPI + Next.js + PostgreSQL/SQLAlchemy |
| `spring-next-pg` | Spring Boot + Next.js + PostgreSQL/JPA |
| `gin-next-pg` | Gin + Next.js + PostgreSQL/GORM |

Không chắc thì chọn `nest-next-pg`.

## 3. Cách A: AI dẫn từ ý tưởng

```bash
npx cc-ai-stack@latest init my-app      # trả lời câu hỏi: stack, hạ tầng, task, ngôn ngữ của tài liệu và của app
cd my-app
claude
```

Lần đầu mở, Claude Code hỏi có tin cậy marketplace `cc-ai-stack` không; đồng ý để có các lệnh `/cc:*`.

Trong Claude Code:

```
/cc:kickoff
```

Rồi mô tả sản phẩm bằng lời thường, ví dụ: "App quản lý công việc cho nhóm 5 người, có đăng nhập, giao việc, nhắc hạn."

Các bước và chỗ bạn cần duyệt:

| Bước | Kết quả | Bạn làm gì | Model |
|---|---|---|---|
| Yêu cầu (`/cc:discovery`) | `docs/prd.md` | trả lời câu hỏi, **duyệt** | opus |
| Kiến trúc (`/cc:architecture`) | `docs/adr/`, `docs/architecture.md` | **duyệt** | opus |
| Hạ tầng (`/cc:infra`) | `docs/infra.md` | **duyệt** | opus |
| Base code (`/cc:scaffold`) | code, test, Docker, CI | xem kết quả | sonnet |
| Backlog (`/cc:backlog`) | `docs/backlog.md`, GitHub issues | **duyệt** | opus |

Sau mỗi bước, Claude in khối **"Bước tiếp theo"** ghi rõ lệnh, model và có nên `/clear` không. Làm theo khối đó. Quên đang ở đâu thì gõ `/cc:next`.

Bước backlog cần repo trên GitHub. Tạo trước đó (đổi `--private` nếu muốn công khai):

```bash
gh repo create my-app --private --source . --push
```

## 4. Cách B: có base code ngay

```bash
npx cc-ai-stack@latest init my-app --preset nest-next-pg --lang vi --yes
cd my-app
npx cc-ai-stack@latest scaffold --dry-run   # xem sẽ chạy gì
npx cc-ai-stack@latest scaffold
pnpm install
git add -A && git commit -m "chore: scaffold"
```

`--yes` nhận mọi mặc định của preset. Bỏ `--yes` nếu muốn trả lời từng câu, ví dụ để chọn app có cả tiếng Việt và tiếng Anh.

Mọi preset mặc định có đăng nhập (`auth: self-jwt`): `scaffold` dựng sẵn đăng ký, đăng nhập và đăng xuất.

## 5. Chạy dự án trên máy

Phần này viết cho preset NestJS. Với preset khác, lệnh đúng nằm ở mục "Hồ sơ dự án" trong `CLAUDE.md`.

```bash
cp .env.example .env      # không commit file .env
pnpm db:up                # bật db (dev) và db-test
pnpm db:migrate           # tạo bảng trong database dev
pnpm dev                  # web http://localhost:3000, API http://localhost:3001
```

Tài liệu API: `http://localhost:3001/api/docs`.

**Cổng bị chiếm** (Docker báo `port is already allocated` hoặc `address already in use`): kiểm tra bằng `ss -ltn`, rồi sửa trong `.env` cả cổng lẫn URL tương ứng. Ví dụ đổi cổng database test từ 5433 sang 5436:

```
DB_TEST_PORT=5436
DATABASE_URL_TEST=postgresql://app:app@localhost:5436/app_test
```

### Kiểm tra

```bash
pnpm lint && pnpm typecheck
pnpm test          # unit + coverage
pnpm test:e2e      # API e2e, dùng database test
pnpm e2e           # e2e trên trình duyệt (Playwright)
pnpm build
```

Lần đầu chạy `pnpm e2e`, Playwright có thể yêu cầu tải trình duyệt: `pnpm --filter web exec playwright install`.

### Tắt và dọn

```bash
docker compose stop                              # tắt, giữ dữ liệu
docker compose --profile test rm -sf db-test     # chỉ gỡ container test
```

`docker compose down -v` **xoá luôn database dev**, kể cả khi có `--profile test`. Chỉ dùng khi bạn thật sự muốn làm lại từ đầu.

## 6. Làm feature và sửa bug

Mở `claude` trong dự án và nói bằng lời thường, skill tự kích hoạt:

| Bạn muốn | Gõ |
|---|---|
| Làm một issue trong backlog | `/cc:dev-workflow #12` |
| Feature mới | `lên plan thêm trường mô tả cho item` |
| Triển khai plan đã duyệt | `/cc:dev-implement docs/plan-<tên>.md` |
| Sửa bug | `fix bug tiêu đề rỗng vẫn lưu` |
| Review trước khi mở PR | `/cc:dev-review` |
| Hỏi bước tiếp theo | `/cc:next` |

Vòng làm việc: ma trận test case → **duyệt** → plan trong `docs/` → **duyệt** → yêu cầu triển khai → test trước, code sau → review → PR → bạn merge.

Mẹo tiết kiệm token: dùng opus cho yêu cầu, kiến trúc, plan; sonnet cho triển khai; `/clear` khi kết quả đã nằm trong `docs/`.

Muốn chạy nhiều phiên cùng lúc (mỗi phiên một git worktree, cổng và database riêng):

```bash
npx cc-ai-stack@latest add slots                  # một lần cho mỗi dự án, rồi commit
npx cc-ai-stack@latest worktree new 12-login
```

## 7. Deploy

Preset mặc định deploy lên một VPS bằng Docker Compose, Caddy và GitHub Actions.

1. Đọc `docs/runbook-deploy.md` để chuẩn bị server và secret.
2. Đặt `DEPLOY_ENV`, `JWT_SECRET` và `API_DB_PASSWORD` trong `.env` của mỗi server. `prod` chỉ deploy từ GitHub khi có required reviewer và biến `PROD_DEPLOY=github`; không thì deploy tay (xem runbook). Đã chọn deploy tay thì đặt `infra.pipelineEnvs: [dev]` trong `.claude-stack/project.yaml` rồi chạy `update` để bỏ hẳn đường `prod` khỏi `deploy.yml` (CLI mới hơn `0.14.x`).
3. Trong Claude Code: `/cc:dev-deploy`. Skill khảo sát chỉ đọc, backup, rồi hỏi bạn xác nhận từng cổng.

Các script có sẵn: `scripts/deploy.sh`, `rollback.sh`, `backup.sh`, `backup-cron.sh`. Muốn backup hằng ngày thì chạy `bash scripts/backup-cron.sh install` trên server; xem mục "Backup and restore" trong runbook.

## 8. Cập nhật và thêm phần sau này

Chạy trong dự án, working tree phải sạch. Lệnh làm trên nhánh riêng và không tự commit.

```bash
npx cc-ai-stack@latest update --dry-run    # xem bản mới đổi gì
npx cc-ai-stack@latest update
npx cc-ai-stack@latest add                 # liệt kê module
npx cc-ai-stack@latest add sentry          # hoặc: add auth self-jwt | add mobile expo | add agent codex
```

Mã thoát `2` nghĩa là có xung đột cần sửa tay. File bạn đã viết lại hẳn thì khai báo ở `update.keep` trong `.claude-stack/project.yaml` (CLI mới hơn `0.14.x`): `update` không ghi vào file đó nữa, chỉ báo khi có bản mới.

## 9. Đã có dự án sẵn?

Dùng `adopt` thay cho `init`; nó không ghi đè code của bạn:

```bash
cd existing-repo
npx cc-ai-stack@latest adopt --dry-run
npx cc-ai-stack@latest adopt
claude        # rồi: /cc:onboard
```

Gỡ ra: `npx cc-ai-stack@latest remove`.

## Tham khảo

- [README tiếng Việt](../README.vi.md): đầy đủ lệnh CLI, hook an toàn, statusline, stack hỗ trợ.
- `npx cc-ai-stack@latest --help`
