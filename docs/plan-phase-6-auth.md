# Plan: Giai đoạn 6a — Module auth (`add auth self-jwt` + scaffold có auth)

- **Trạng thái:** Đã duyệt 2026-12-14 (Q1–Q7). Khảo sát lại 2026-12-26 sau 6g, 6h, 6j, 6k; phần thay đổi và Q8–Q10 (mục 7) **đã duyệt 2026-12-26**. M0, M1 đã merge; M2 ở PR #125; M3 ở PR #126; M4 đã làm (mục 9)
- **Ngày tạo:** 2026-12-14
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 7, giai đoạn 6)
- **Plan trước:** [`plan-phase-4b.md`](plan-phase-4b.md) (cơ chế `add`, ghép 3 chiều, `tracked`/`seed`), [`plan-phase-3b.md`](plan-phase-3b.md) (pack Sentry theo từng stack)
- **Làm sau:** 6g, 6h, 6k (đã merge vào `main`, chưa phát hành) và [`plan-db-runtime-role.md`](plan-db-runtime-role.md) (PR #121, chưa merge)
- **Ma trận test:** [`test-matrix-phase-6-auth.md`](test-matrix-phase-6-auth.md)
- **Cỡ task:** **L** — chạm quyền truy cập, migration DB, secret và pipeline deploy. Mỗi mốc phải qua review độc lập (`dev-review`).

## 1. Mục tiêu

Dự án sinh ra có đăng nhập chạy được, test được, deploy được trên mọi backend T1, thay vì để AI tự viết auth từ backlog:

```bash
npx cc-ai-stack@latest add auth self-jwt --dry-run   # dự án có điểm nối (M0), chưa dựng auth
npx cc-ai-stack@latest add auth self-jwt --yes
pnpm install && pnpm db:up && pnpm test && pnpm test:e2e && pnpm e2e
```

Trong plan này, **R** là bản phát hành đầu tiên có 6a. Không ghi số phiên bản: npm mới có `0.14.2`, các số `0.15.0`–`0.18.0` trong các plan cũ chưa bản nào ra.

**Xong khi:**

1. `scaffold` một dự án mới có `auth: self-jwt` + backend T1 sinh luôn module auth (không còn nằm ở danh sách `later`).
2. `add auth self-jwt` trên dự án đã có điểm nối (M0) và chưa dựng auth cho kết quả giống scaffold mới ở mọi file chưa bị sửa.
3. `scaffold-e2e` xanh với mọi biến thể ở mục 3.8 (lint, typecheck, unit + coverage, test e2e API, Playwright có đăng nhập, compose up).
4. `update` **không** thêm biến, secret, file hay migration auth vào dự án chưa dựng auth.
5. Unit test `cli/` 100% pass, coverage giữ quanh 97% lines / 92% branches; README hai bản, CHANGELOG; phát hành R qua workflow 4a.

**Ngoài phạm vi:** `self-session` và các nhà cung cấp ngoài (Better Auth, Auth.js, Keycloak, Clerk, Auth0, Supabase, Firebase, Cognito) — vẫn do AI dẫn dắt qua `dev-workflow`; quên mật khẩu, xác minh email; OAuth; RBAC; 2FA; `add auth` trên dự án `adopt`; tách tài khoản DB trên AWS.

## 2. Hiện trạng (khảo sát lại 2026-12-26, branch `feat/db-runtime-role`)

### 2.1 Không đổi so với 2026-12-14

- Cả 9 preset và catalog mặc định `auth: self-jwt`. Vì vậy `add auth` phải phân biệt "đã khai báo" với "đã dựng" (3.2).
- `planScaffold` vẫn đưa `auth` vào `later`; `BackendPack`, `WebPack`, `MobilePack` chưa có mục `auth`; `MODULES` chưa có `auth`.
- Web gọi `/api` cùng origin (Caddy, ALB hoặc proxy của dev server) → dùng cookie được. Expo gọi khác origin → Bearer.

### 2.2 Đã đổi (6g, 6h, 6k, `app_api`)

| Phần | Hiện trạng | Ảnh hưởng |
|---|---|---|
| `src/lib/api.ts` (web, Vue) | Một chỗ gọi API, có `ApiError`, sẵn chú thích chỗ xử lý `401` | Tự refresh đặt ở đây |
| Expo `src/items/api.ts` | `fetch` riêng, không qua lớp chung, không xử lý `401` | M3 phải thêm lớp gọi có token |
| i18n | Chữ nằm ở `src/i18n/messages/en.json` (pack chung) và `vi.json` (pack `i18n-*`). Next.js, Nuxt chuyển trang sang `/[locale]` | Auth cần thêm chữ vào file có sẵn; điểm nối đặt ở component, không ở trang |
| Test gọi `/items` | Khoảng 25 file: e2e API của 4 backend, test của Spring và Sentry-Spring, `smoke`, `ui`, `api-contract`, `forms`, `i18n` spec, và `ci/deploy-e2e.sh` | Auth bật là các test này nhận `401`. Plan cũ chỉ tính 3 smoke test |
| Deploy `vps-compose` | API chạy bằng `app_api` (PR #121); default privileges cấp quyền ghi dòng cho bảng mới | `users`, `refresh_tokens` không cần thêm quyền. AWS vẫn dùng chung một tài khoản |
| `Caddyfile` | `DOMAIN` rỗng → chỉ HTTP cổng 80 | Cookie `Secure` cố định sẽ làm đăng nhập hỏng trên server chưa có domain (Q8) |
| CLI cũ hơn | `update` từ chối khi dự án được ghi bằng CLI mới hơn (`update.newer`) | CLI cũ không gỡ nhầm phần auth |

### 2.3 Chỗ plan cũ sai

| Plan cũ | Thực tế | Sửa ở |
|---|---|---|
| Pack auth "sửa `app.module.ts`, `main.py`, router" | Pack chỉ **chép đè cả file**, chuyển, xoá, gộp `package.json` và điền placeholder (`scaffold/overlay.ts`). `main.py` và `configure-app.ts` còn bị pack CORS thay | 3.4 |
| "Sentry sửa cùng `app.module.ts`" | Sentry thay các file riêng (`observability.module.ts`, `report-error.ts`) | 3.4 |
| Secret của ECS ở SSM | Terraform dùng Secrets Manager | 3.5 |
| `add auth` trên dự án scaffold `0.16.x`/`0.17.0` | Các bản này không tồn tại | 3.2, 3.8 |
| Biến thể mới chỉ cần thêm migration | `add` trên dự án đã có migration riêng sẽ trùng số (Flyway, goose) hoặc tạo hai head (Alembic) | 3.6 |

## 3. Thiết kế

### 3.1 Phương án

| Phương án | Ưu | Nhược | Kết luận |
|---|---|---|---|
| **A. Pack theo stack** (`auth-<backend>` ×4, `auth-web-react`, `auth-web-vue`, `auth-expo`), dùng chung cho `scaffold` và `add` | Đã kiểm thử, lặp lại được | Nhiều pack, phải giữ một hợp đồng API | **Chọn** |
| B. `add auth` chỉ ghi manifest, để AI viết | Rẻ | Không lặp lại, khó kiểm thử bảo mật | Loại |
| C. Thư viện auth (Better Auth) | Ít code | Chỉ cho TS | Loại cho v1 |

### 3.2 "Đã khai báo" và "đã dựng"

Field `auth` trong manifest giữ nguyên nghĩa. Pack đã dựng ghi trong `.claude-stack/managed.json`: `modules: ["auth"]` (file cũ không có thì là `[]`; `isManaged` kiểm kiểu).

- `scaffold`: `auth: self-jwt` + backend có pack → dựng và ghi `modules`.
- `planScaffold(manifest, { built })`: pack auth chỉ có mặt khi scaffold lần đầu hoặc `built` chứa `auth`.
- **Mọi nơi gọi `planScaffold` hoặc `renderManaged` phải truyền `built`:** `commands/scaffold.ts`, `scaffold/run.ts`, `commands/update.ts`, `commands/add.ts`, `update/add.ts`, `update/render.ts`, `update/modules.ts`. Sót một chỗ thì `add sentry` hoặc `add mobile` trên dự án có auth sẽ chép đè điểm nối bằng bản rỗng.
- `add mobile expo` trên dự án đã dựng auth phải sinh app có màn đăng nhập (M3; trước M3 thì từ chối).
- `add auth self-jwt`:
  - `modules` đã có `auth` → "đã có", exit 0.
  - `auth` khác `self-jwt`, `none`, `auto` → từ chối `add.taken`.
  - `none`/`auto` → đổi manifest và dựng. `self-jwt` → chỉ dựng (`Change.edit` thành tuỳ chọn).
  - Có dấu hiệu auth tự viết (`apps/api/src/auth/`, `app/auth/`, `internal/auth/`, `security/` của Spring, dependency JWT) → từ chối `add.authExists`. Điểm nối rỗng của M0 không tính là dấu hiệu.
  - Thiếu điểm nối (scaffold bằng CLI chưa có M0, gồm mọi bản ≤ `0.14.2`) → từ chối `add.authFoundation`, liệt kê file thiếu, gợi ý `dev-workflow` (Q7). Nhận biết bằng file có mặt, không bằng số phiên bản.
  - `adopt`, chưa scaffold, stack chưa có pack → từ chối như `codeChange`.

### 3.3 Hợp đồng API (giống nhau ở 4 backend)

| Endpoint | Vào | Ra | Ghi chú |
|---|---|---|---|
| `POST /api/auth/register` | `{ email, password }` | `201 { id, email }` + cookie | email chữ thường, trim; mật khẩu 8–128; trùng → `409`; `AUTH_REGISTRATION=closed` → `403` |
| `POST /api/auth/login` | `{ email, password }` | `200 { id, email }` + cookie | sai email hoặc mật khẩu: cùng `401`, cùng thông điệp, thời gian xấp xỉ |
| `POST /api/auth/refresh` | refresh token | `204` + token mới | xoay vòng; dùng lại token đã thu hồi → thu hồi cả family |
| `POST /api/auth/logout` | | `204` | chưa đăng nhập vẫn `204` |
| `GET /api/auth/me` | cookie / Bearer | `200 { id, email }` / `401` | |
| `GET/POST /api/items` | | như hiện tại, gồm phân trang | cần đăng nhập |
| `GET /api/health`, `/api/docs` | | như cũ | công khai |

- **Access token:** JWT HS256, 15 phút, `sub`, kiểm `exp`, `iss`, cố định thuật toán. Cookie `access_token`: `HttpOnly; SameSite=Lax; Path=/api`.
- **Refresh token:** 32 byte ngẫu nhiên, lưu hash SHA-256 (`refresh_tokens`: `id, user_id, token_hash, family_id, expires_at, revoked_at, created_at`), 14 ngày. Cookie `HttpOnly; SameSite=Strict; Path=/api/auth`.
- **Cờ `Secure`:** đặt khi request đến bằng HTTPS (`X-Forwarded-Proto` từ proxy), theo Q8.
- **Expo:** cần nhận token trong body thay vì cookie. Chốt cách yêu cầu (header hoặc endpoint riêng) ngay trong hợp đồng ở M1, để M3 không đổi API. Web không bao giờ nhận token trong body.
- **Mật khẩu:** Argon2id (`@node-rs/argon2`, `argon2-cffi`, `Argon2PasswordEncoder` + BouncyCastle, `golang.org/x/crypto/argon2`).
- **CSRF:** `SameSite` + endpoint ghi chỉ nhận `application/json`. Spring tắt CSRF mặc định, có comment lý do.
- **Giới hạn thử đăng nhập:** trong bộ nhớ, theo `ip + email`, 10 lần / 15 phút → `429`. **IP lấy từ hop cuối của `X-Forwarded-For` do proxy ghi.** Nếu dùng địa chỉ kết nối thì mọi người dùng chung IP của Caddy, và ai cũng khoá được tài khoản người khác.
- **Lỗi:** `401`, `403`, `409`, `429` theo định dạng `{ statusCode, message, error }` của 6h, có `X-Request-Id`. Log đăng nhập sai và dùng lại refresh cũ; không ghi email, mật khẩu, token.
- **Bảng `users`:** `id, email (unique), password_hash, created_at`.
- **`JWT_SECRET`** (≥ 32 byte): kiểm cùng chỗ với các biến khác của 6h; thiếu hoặc ngắn → app không khởi động, chỉ báo tên biến.

### 3.4 Điểm nối và pack

Pack không vá được file, nên pack nền có sẵn **file điểm nối rỗng**, pack auth chép đè đúng các file đó (giống cách Sentry dùng `observability.module.ts`). Điểm nối làm ở M0.

| Nơi | Điểm nối (tên chốt ở M0) | Bản rỗng | Bản của pack auth |
|---|---|---|---|
| NestJS | `src/auth/auth.module.ts`, được `app.module.ts` import | module rỗng | controller, service, guard toàn cục (`APP_GUARD`), `@Public()` cho `health` |
| FastAPI | `src/app/auth_setup.py`, được cả hai bản `main.py` gọi | không làm gì | router auth + dependency bảo vệ router `items` |
| Spring | không cần (component scan, `SecurityFilterChain`) | — | package `security/` |
| Gin | `internal/app/auth.go`, được `app.go` gọi | không route, không middleware | route `/auth/*`, middleware cho `items` |
| Web React / Vue | `src/auth/gate` bao nội dung `AppShell` | render nguyên con | `AuthGate`, form đăng nhập/đăng ký, nút đăng xuất |
| `lib/api.ts` | hook khi gặp `401` | ném `ApiError` | refresh **một lần** dù nhiều request cùng `401`, rồi thử lại |
| Playwright | `e2e/fixtures.ts`, mọi spec import từ đây | xuất lại `@playwright/test` | đăng nhập bằng tài khoản test trước mỗi spec |
| Expo | `src/auth/` bao `_layout` | render nguyên con | màn đăng nhập, `expo-secure-store`, Bearer |

Spec do người dùng tự viết import thẳng `@playwright/test` sẽ nhận `401` sau `add auth`; `followUp` phải nói điều này.

**Chữ trên màn hình:** thêm trường `json` vào `pack.json` để gộp khoá `auth.*` vào `en.json` và `vi.json`; khi `add` chỉ thêm khoá còn thiếu (như `addMissing` đang làm với `package.json`). Không đưa sẵn chữ auth vào pack nền, vì như vậy dự án không dùng auth cũng mang theo.

Pack auth áp **sau** web, forms và pack backend/ORM, **trước** pack i18n của web (i18n chuyển trang). Migration chỉ thêm bảng, không sửa bảng `items` (Q2).

### 3.5 Cấu hình và hạ tầng

| Chỗ | Việc |
|---|---|
| `_env.example`, `_env.prod.example` | `JWT_SECRET`, `AUTH_REGISTRATION` |
| `docker-compose.yml`, `docker-compose.prod.yml` | truyền biến vào `api` qua placeholder; không dùng `${JWT_SECRET:?}` |
| `scripts/deploy.sh`, `rollback.sh` | dự án có auth: dừng trước khi đụng tới gì nếu thiếu `JWT_SECRET` (khuôn `require_api_db_password`) |
| Terraform ECS | secret mới trong Secrets Manager, có version để xoay vòng |
| `ci.yml`, `playwright.config.ts` | `JWT_SECRET` chỉ dùng cho test |
| `ci/deploy-e2e.sh` | đăng ký, giữ cookie trước khi gọi `/api/items` (chạy HTTP, không domain) |
| `docs/runbook-deploy.md` (en, vi) | sinh và xoay vòng secret; đóng đăng ký; HTTP không domain gửi mật khẩu không mã hoá |

### 3.6 Migration

| Stack | Scaffold mới | `add auth` trên dự án đã có migration riêng (Q10) |
|---|---|---|
| Prisma | `User`, `RefreshToken` + migration theo thời gian | Thứ tự theo tên thời gian, không trùng. Model đặt ở file riêng `prisma/auth.prisma`: cần `prisma.config.ts` trỏ `schema` vào thư mục ngay từ M0 (**giả định, kiểm ở M0**) |
| Alembic | revision `auth`, `down_revision = "0001"` | đọc head hiện tại và nối sau; nhiều head → từ chối |
| Flyway | `V2__auth.sql` | số `V<n>` kế tiếp |
| goose | `00002_auth.sql` | số kế tiếp |

Model SQLAlchemy phải được `migrations/env.py` import, nếu không lần autogenerate sau sẽ đề xuất xoá bảng auth.

### 3.7 Thay đổi CLI, skill, tài liệu

| File | Việc |
|---|---|
| `scaffold/stacks.ts` | mục `auth` cho `BackendPack`, `WebPack`, `MobilePack` |
| `scaffold/plan.ts` | nhận `built`; thêm pack auth; bỏ `auth` khỏi `optional` |
| `scaffold/overlay.ts` | gộp trường `json` |
| `update/modules.ts`, `update/add.ts`, `update/apply.ts`, `fs/writer.ts` | logic 3.2, `modules`, đánh số migration |
| `commands/add.ts` `followUp` | `pnpm install`, lệnh migrate, `JWT_SECRET`, spec tự viết |
| `commands/scaffold.ts`, `i18n/{en,vi}.json`, `catalog/catalog.ts`, `ownership.json` | ghi `modules`; khoá `add.authExists`, `add.authFoundation`; `self-session` xuống T2 (Q5); file auth trong `apps/*/src` là `seed` |

Skill: `scaffold` (auth dựng sẵn), `dev-workflow` mục "Modules the CLI adds", `backlog/references/slicing.md` dòng 6 đang lấy `auth` làm ví dụ "khai báo nhưng chưa dựng", `next/references/transitions.md`, `agent-rules/{en,vi}`, danh sách case bảo mật auth cho `dev-test-matrix` (chưa có thư mục `references/`). Mỗi skill sửa có eval mới (C-EVAL-AUTH-01..03).

### 3.8 Ma trận `scaffold-e2e`

Ma trận hiện có hơn 25 biến thể, hầu hết theo preset nên tự có auth khi M1–M3 xong. Trong lúc mới có NestJS (M1), backend khác vẫn để `auth` ở `later`. Thêm:

- `add-auth-nest-next`: scaffold bằng CLI của commit M0 với `auth: none` → `add auth self-jwt` bằng CLI mới → toàn bộ kiểm tra.
- `update-no-auth`: scaffold bằng `cc-ai-stack@0.14.2` → `update` bằng CLI mới → không có gì của auth; chạy tiếp `add auth` → bị từ chối, không đổi file nào.
- Mỗi pack auth được build ít nhất một lần: nest+next, nest+vue, fastapi+vite, spring+nuxt, gin+next, nest+next+expo; ít nhất một biến thể có i18n cho mỗi web stack.
- Một biến thể `auth: none`.

## 4. Mốc triển khai

| Mốc | Việc | Đầu ra | Ước lượng |
|---|---|---|---|
| **M0** (mới) | Điểm nối ở 4 backend, web, Expo, Playwright; `prisma.config.ts` trỏ thư mục. Chưa có hành vi auth | Ma trận hiện có vẫn xanh | 1,5 ngày |
| **M1** | Hợp đồng API, `modules`, `planScaffold(built)`, gộp `json`, `add`; `auth-nestjs` + `auth-web-react`; Playwright có đăng nhập; hạ tầng VPS + CI | nest-next, nest-react xanh; `add auth` trên nest-next | 5 ngày |
| **M2** | `auth-fastapi`, `auth-spring`, `auth-gin`, đánh số migration khi `add` | Mọi backend xanh | 5 ngày |
| **M3** | `auth-web-vue`, `auth-expo`, Terraform, job `update-no-auth`, `add-auth-*` | Toàn ma trận xanh | 3,5 ngày |
| **M4** | Skill, eval, README, CHANGELOG; round 2–3; RC của R lên `next`, rồi phát hành khi bạn đồng ý | Phát hành | 1,5 ngày |

Tổng ≈ **16,5 ngày** (cũ 14; thêm M0 và phần test cần đăng nhập). Ước lượng thô. Mỗi mốc một PR, qua review độc lập.

**Thứ tự với bản phát hành:** M0 nên merge trước bản phát hành kế tiếp (Q9). Khi đó mọi dự án scaffold từ bản đó đều `add auth` được.

**Branch:** tách từ `main` sau khi PR #121 merge; nếu làm trước thì tách từ `feat/db-runtime-role`, vì M1 sửa cùng `docker-compose.prod.yml`, `deploy.sh` và `ci/deploy-e2e.sh`.

## 5. Kiểm thử

Theo [`test-matrix-phase-6-auth.md`](test-matrix-phase-6-auth.md) và 3 round của `~/.claude/CLAUDE.md`:

| Round | Việc |
|---|---|
| 1 | Unit/integration CLI (modules, `planScaffold`, `managed.json`, gộp `json`, đánh số migration, `followUp`); unit + e2e API trong từng pack |
| 2 — Claude in Chrome | `nest-next-pg` vừa sinh: đăng ký → đăng nhập → thêm item → reload → đăng xuất; console, network, cờ cookie |
| 3 — Playwright MCP | `gin-nuxt` hoặc `spring-vue`: hết hạn → tự refresh, dùng lại refresh cũ, `429`, màn 320px, bấm đúp |

Một bộ test hợp đồng auth chung trong `web-e2e` chạy trên cả 4 backend. Bug từ round 2–3 → thêm vào bộ này.

## 6. Rủi ro và rollback

| Rủi ro | Giảm thiểu |
|---|---|
| `update` thêm auth vào dự án cũ → deploy lỗi | `modules` + `planScaffold(built)`; job `update-no-auth` |
| Sót chỗ truyền `built` → `add sentry`/`add mobile` gỡ mất auth | C-ADD-AUTH-04, C-ADD-AUTH-14; `built` là tham số bắt buộc trong kiểu |
| `add auth` xung đột ở file người dùng hay sửa (`en.json`, `pom.xml`, `go.mod`, `schema.prisma`) | Gộp `json` theo khoá; file Prisma riêng; xung đột còn lại vào `pending/`, exit 2; C-ADD-AUTH-13 |
| Bốn bản cài đặt lệch nhau | Một bộ test hợp đồng chung |
| Giả mạo `X-Forwarded-For` để né giới hạn, hoặc dùng chung IP proxy | Chỉ tin một hop; C-API-19 |
| Argon2 cần build native (Node) | Bản prebuilt; `allowBuilds` nếu cần; kiểm Docker trên CI |
| Giới hạn trong bộ nhớ không chia sẻ giữa nhiều instance | Ghi trong runbook |
| Server thiếu `JWT_SECRET` | `deploy.sh` dừng sớm; app fail fast; `followUp` in biến |

**Rollback:** `add auth` ghi trên nhánh `chore/cc-ai-stack-add-auth-self-jwt`, không commit → bỏ nhánh. Sau khi merge: migration chỉ thêm bảng, revert PR; bảng để lại vô hại, muốn xoá thì dùng migration down (Alembic, goose) hoặc `DROP TABLE` ghi trong runbook. Bản CLI lỗi → `npm dist-tag` về bản trước theo `docs/releasing.md`.

## 7. Quyết định

Đã chốt 2026-12-14 (Q1–Q6) và 2026-12-15 (Q7):

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Dự án mới `auth: self-jwt` dựng auth luôn? | **Dựng luôn** |
| Q2 | Item thuộc từng user? | **Không**, chỉ yêu cầu đăng nhập |
| Q3 | Màn đăng nhập Expo trong 6a? | **Có**; API hỗ trợ cookie và Bearer từ M1 |
| Q4 | Giới hạn thử đăng nhập trong bộ nhớ? | **Đủ cho v1** |
| Q5 | `self-session`? | **Hạ xuống T2** |
| Q6 | Đăng ký tự do? | **Có**, tắt bằng `AUTH_REGISTRATION=closed` |
| Q7 | Dự án thiếu phần nền? | **Từ chối** `add auth`, nhận biết bằng file |

Đã chốt 2026-12-26, sau khi khảo sát lại:

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q8 | Server `vps-compose` chưa có `DOMAIN` chạy HTTP: cookie `Secure` thế nào? | **Theo giao thức của request.** HTTP vẫn đăng nhập được, runbook cảnh báo mật khẩu đi không mã hoá |
| Q9 | Tách M0 thành PR riêng và merge trước bản phát hành kế tiếp? | **Có.** Không phát hành bản nào trước khi M0 merge |
| Q10 | `add auth` trên dự án đã có migration riêng? | **Đánh số tiếp** (Flyway, goose), nối sau head (Alembic); nhiều head thì từ chối |

Còn mở: không.

## 8. Đã xác minh / giả định

- **Đã xác minh (đọc code 2026-12-26):** cơ chế pack và điểm nối Sentry; nơi gọi `planScaffold`/`renderManaged`; `lib/api.ts` web và Expo; `Caddyfile`; Prisma đang dùng một file schema; các file test gọi `/items`; CLI cũ bị chặn bởi `update.newer`.
- **Giả định (kiểm ở M0/M1):** Prisma 7.10 đọc schema nhiều file theo thư mục mà không đổi chỗ migration; `@node-rs/argon2` chạy trên image Node hiện dùng; Spring Security + BouncyCastle vừa 1024 MiB; proxy của Next.js và Nuxt giữ `Set-Cookie` và `X-Forwarded-For`; `go.mod` sau `go mod tidy` vẫn ghép được khi `add`.

## 9. Kết quả triển khai

### M0 — điểm nối (branch `feat/auth-foundation`, tách từ `main` sau PR #121)

**Tên điểm nối đã chốt:**

| Nơi | File rỗng | Được nối ở |
|---|---|---|
| NestJS | `src/auth/auth.module.ts`; `PrismaService` chuyển sang `src/prisma/prisma.module.ts` (`@Global`) để `AuthModule` dùng chung một pool | `app.module.ts` (`imports`) |
| FastAPI | `src/app/auth_setup.py` (`register`, `protected`) | `main.py` (cả bản CORS) |
| Gin | `internal/app/auth.go` (`protect`) | `app.go` |
| Spring | không cần | — |
| Web React / Vue | `src/auth/gate.tsx` / `AuthGate.vue`, `src/auth/session.ts` (`renewSession`) | `AppShell`, `lib/api.ts` (gửi lại một lần khi `401`) |
| Expo | `src/auth/gate.tsx`, `src/auth/session.ts` (`authFetch`) | `_layout.tsx`, `items/api.ts` |
| Playwright | `e2e/fixtures.ts` | mọi spec |

Nút đăng xuất do `AuthGate` tự vẽ, nên header không cần điểm nối riêng. `prisma.config.ts` trỏ `schema: 'prisma'`.

**`update` và điểm nối:** mọi file của M0 là `seed`, `update` chỉ render file `tracked`, nên dự án cũ không nhận điểm nối (đúng với Q7). Nhận biết "có nền" ở M1 vẫn nên xét cả việc đã nối (file nối có tham chiếu điểm nối), vì người dùng có thể tự xoá hoặc viết lại file nối.

**Phụ thuộc còn để M1/M2:** `pom.xml`, `go.mod`, `pyproject.toml` cần placeholder cho dependency auth (khuôn `API_SENTRY_DEPENDENCY`); `config.py` và `main.py` của FastAPI bị pack CORS thay, nên pack auth kiểm `JWT_SECRET` trong `auth_setup.py`, không sửa `config.py`.

**Kết quả test M0 (2026-12-26):**

| Phần | Kết quả |
|---|---|
| Round 1 — CLI | 1478/1478 (100%); coverage 97,02% statements, 92,93% branches, 98,51% functions, 98,46% lines; lint, typecheck sạch. Thêm `scaffold-auth-foundation.test.ts` (11 case, C-SCF-AUTH-05) |
| Round 1 — project sinh ra | `ci/exercise-project.sh` (lint, typecheck, unit + coverage, build, e2e API, Playwright trên dev server và trên compose) PASS 6/6: nest-next (Sentry, vi/en), nest-vue, nest-nuxt (en/vi), nest-next-expo, fastapi-next, gin-next |
| Round 2 — Claude in Chrome | nest-next: thêm item, tải lại, đổi ngôn ngữ; không lỗi console của app |
| Round 3 — Playwright MCP | nest-nuxt: SSR có form, bấm đúp chỉ tạo một item, 320px không tràn, `401` không bị gửi lại bởi hook (hai request là `retry: 1` của TanStack Query), 404 đúng |

**Chưa kiểm cục bộ:** Spring (máy có Java 17, cần 25), Terraform, AWS; `add` trên dự án sinh bởi bản đã phát hành (CI cũng chưa có: job `upgrade` chỉ dùng `nest-next-pg`). Unit test CLI phủ `add mobile expo` trên FastAPI thiếu `auth_setup.py` (C-ADD-AUTH-15). CI `scaffold-e2e` chạy đủ ma trận trên PR. Cục bộ bỏ cờ `--with-deps` của `playwright install` (cần sudo).

**Vận hành:** không thêm biến môi trường, migration hay config; `update` không đổi gì ở dự án cũ. Chưa commit.

**Review độc lập (2026-12-26):** 4 phát hiện, đều đã xử lý: (1) `add mobile expo` trên FastAPI sinh trước M0 tạo `main.py` import `auth_setup` không tồn tại → `update/add.ts` tạo file đi kèm còn thiếu, test C-ADD-AUTH-15; (2) câu sai về phạm vi unit test → đã sửa; (3) test Vue chưa kiểm template → đã bổ sung; (4) `PrismaService` không inject được vào `AuthModule` → thêm `PrismaModule`. Sau sửa: CLI 1479/1479, coverage 98,46% lines / 92,92% branches; nest-next-expo (Sentry) chạy lại `exercise-project.sh` PASS.

### M1 — NestJS + React (branch `feat/auth-nest-react`, tách từ `feat/auth-foundation`)

**Đã làm:**

- CLI: `planScaffold(manifest, { built })`, `modulesToBuild`, `modules` trong `managed.json`, `update` render theo `built`, `add auth self-jwt`, gộp `json` vào file JSON, catalog (`self-session` chuyển sang tier 2).
- Pack `auth-nestjs` (register/login/refresh/logout/me, Argon2id, cookie hoặc token, giới hạn thử, migration) và `auth-web-react` (form, gate, làm mới phiên một lần giữa nhiều tab, fixture Playwright có đăng nhập).
- Hạ tầng VPS + CI: `JWT_SECRET`, `AUTH_REGISTRATION` trong `.env*` và compose, `require_jwt_secret` trong deploy/rollback, runbook en/vi.
- `ci/deploy-e2e.sh`: đăng nhập khi project có auth; kiểm thiếu `JWT_SECRET`, `401`, cookie không `Secure` trên HTTP, giả mạo `X-Forwarded-For`.
- `scaffold-e2e.yml`: job `upgrade (add)` đặt `auth: none` trước khi `add mobile expo`.

**Khác với plan:**

- Chỉ dựng auth cho NestJS + Next.js/React, không mobile, target không có hoặc `vps-compose`. Chỗ khác vẫn để `later`.
- Pack auth đứng **sau** pack ngôn ngữ (cần `vi.json` có sẵn; auth không viết trang nên không cần i18n xử lý lại).
- App xin token bằng header `X-Auth-Mode: token`; refresh token chỉ đọc từ body, trả `200`.
- `add mobile` và `add deploy aws-ecs` bị từ chối trên project đã dựng auth cho tới M3.
- `AuthGate` render trang (ẩn) trong lúc kiểm tra phiên: nếu không, địa chỉ không tồn tại trả `200` thay vì `404`.
- `api.test.ts` của web mock `renewSession`. **PR #122 (M0) cần cùng sửa đổi này** nếu M0 được phát hành trước M1: sau `add auth`, test bản M0 sẽ đỏ.

**Kết quả test (2026-12-26):**

| Phần | Kết quả |
|---|---|
| Round 1 — CLI | 1525/1525 (100%); coverage 97,07% statements, 92,96% branches, 98,57% functions, 98,5% lines; lint, typecheck sạch |
| Round 1 — project sinh ra | `exercise-project.sh` PASS: nest-next (Sentry, vi/en): API 85/85 (99,06% lines, 88,53% branches), web 79/79 (95,62% lines), e2e API 12/12, Playwright dev 29 pass/4 skip, compose 32 pass/1 skip. nest-react (en): API 82/82, web 63/63 (99,35% lines), e2e API 12/12, Playwright 20/3 skip và 23. `add auth` trên nest-next: API 82/82, web 64/64, e2e 12/12, Playwright 21/3 skip và 24. nest-vue (không auth): lint, typecheck, web 47/47 |
| Migration | `prisma migrate diff` so với schema: không khác biệt |
| Deploy giả lập | `ci/deploy-e2e.sh` trên nest-react có auth: A5b PASS |
| Round 2 — Claude in Chrome | nest-next: tạo tài khoản, thêm item, tải lại, đổi ngôn ngữ, đăng xuất; JavaScript không đọc được cookie, sau đăng xuất `401`; không lỗi console của app |
| Round 3 — Playwright MCP | nest-react: bấm đúp chỉ tạo một tài khoản; hai tab hết hạn cùng lúc chỉ refresh một lần; dùng lại refresh token cũ thì phiên bị thu hồi; email trùng, lần thử thứ 11 `429`; gửi form `415`, email chứa NUL `400`; 320px không tràn |

**Bug tìm được khi test, đã sửa:** 404 trả `200` (spec Playwright 404 có sẵn là test tái hiện, thêm kiểm trong `gate.test.tsx`); chuỗi literal giống secret trong hai file spec của API làm gitleaks báo.

**Chưa kiểm:** CI trên GitHub (chưa push); job `upgrade (add)` sau khi sửa; `add auth` trên project sinh bởi bản đã phát hành; chưa có job CI `add auth` (plan đặt ở M3); Server hạ tầng thật, HTTPS thật.

**Lỗi có sẵn, ngoài phạm vi M1:** bước gitleaks trong CI của project sinh ra báo `generic-api-key`/`sentry-access-token` trên các hash trong `.claude-stack/managed.json` (dự án sinh từ `main`: 5 chỗ; project có auth: 17 chỗ). Nên sửa bằng allowlist `.gitleaks.toml` ở một PR riêng.

**Vận hành:**

- Biến mới: `JWT_SECRET` (tối thiểu 32 byte, API không khởi động nếu thiếu), `AUTH_REGISTRATION` (`closed` để chặn đăng ký). Trên server phải thêm vào `.env` trước lần deploy đầu; đổi `JWT_SECRET` làm access token cũ mất hiệu lực.
- Migration mới `20260102000000_auth` (bảng `users`, `refresh_tokens`).
- Giới hạn đăng nhập nằm trong bộ nhớ, đếm theo IP do proxy ghi: API phải đứng sau proxy đặt `X-Forwarded-For`. Rewrite của Next.js ở môi trường dev chuyển nguyên header này.
- Một PR riêng cho M1, base là `feat/auth-foundation` (PR #122).

**Review độc lập M1 (2026-12-26):** 8 phát hiện.

| # | Phát hiện | Xử lý |
|---|---|---|
| 1 | Logout hoặc token dùng lại chạy cùng lúc với refresh để lại một token còn sống | Sửa: refresh và revoke khoá dòng `users` (`FOR NO KEY UPDATE`). Hai test e2e tái hiện, đỏ trước khi sửa |
| 2 | Chưa test log và định dạng lỗi (C-API-16, 22) | Thêm test |
| 3 | Test logout của app không kiểm được gì | Sửa test |
| 4 | Thiếu test `remove` (C-ADD-AUTH-09) | Thêm test |
| 5 | Thiếu test file bị sửa (C-ADD-AUTH-13) | Thêm test: ghép không được thì có conflict marker, exit 2 |
| 6 | Màn đăng nhập ở `/en` chưa có test (C-WEB-11) | Thêm test vào `e2e/auth.spec.ts` |
| 7 | `JWT_SECRET` chứa `$` bị compose thay giá trị | Sửa: deploy/rollback chỉ nhận chữ, số và `. _ ~ + / = -` |
| 8 | Thiếu test catalog (C-CAT-01) | Thêm test |

Thêm cho C-ADD-AUTH-07 (dự án `adopt`) và C-ADD-AUTH-08 (working tree bẩn, chạy hai lần).

Sau sửa: CLI 1532/1532 (coverage 98,5% lines, 92,96% branches). Project nest-next có vi/en: `exercise-project.sh` PASS (API unit 83/83, web 71/71, e2e API 14/14, Playwright 30 pass/4 skip và 33 pass/1 skip).

### M2 — FastAPI, Spring Boot, Gin (branch `feat/auth-backends`, tách từ `main` sau PR #124)

**Đã làm:**

- Pack `auth-fastapi`, `auth-spring`, `auth-gin` theo hợp đồng 3.3, dùng chung `auth-web-react`.
- CLI: `add auth self-jwt` cho ba backend (nhận biết "tự làm xác thực" theo từng stack); `update/migrations.ts` đánh số migration theo dự án (Flyway, goose: số kế tiếp; Alembic: nối sau head, nhiều head thì từ chối với `add.migrationHeads`).
- Sửa nền M0 (chưa phát hành): Gin `protect` nhận `getenv` và trả về lỗi để app không khởi động khi thiếu `JWT_SECRET`; thêm `internal/app/sign_in_test.go` làm điểm nối cho test.

**Khác với plan:**

- Như M1: chỉ Next.js/React, không mobile, target không có hoặc `vps-compose`.
- Gin: `openapi.yaml` viết tay nên route auth được chèn bằng placeholder.
- Spring mặc định từ chối (deny by default): đường dẫn không tồn tại trả `401` cho người chưa đăng nhập, không phải `404`.
- CI `scaffold-e2e` không cần sửa: ma trận đã có các preset và biến thể Sentry của ba backend.

**Kết quả test (2026-12-26):**

| Phần | Kết quả |
|---|---|
| Round 1 — CLI | 1563/1563 (100%, trước review); coverage 98,52% lines, 97,08% statements, 92,96% branches, 98,59% functions; lint, typecheck sạch |
| Round 1 — project sinh ra | `exercise-project.sh` (cục bộ, không `--with-deps`, DB test cổng 5443) PASS cho cả scaffold và `add auth` có migration riêng của fastapi-next, spring-next, gin-next: e2e API, Playwright dev 22 pass/3 skip, compose 25 pass, web 64/64 |
| Coverage project | FastAPI 98,94% (92 pass/2 skip sau khi thêm test); Spring 97,76% lines (94/94); Gin 87,0% statements (ngưỡng 80%) |
| Biến thể Sentry | Ba backend: lint, typecheck, unit, e2e API PASS |
| Round 2 — Claude in Chrome | gin-next: tạo tài khoản, đăng xuất, sai mật khẩu; JavaScript không đọc được cookie; `409`, `415`, trường lạ và body quá lớn `400`; không lỗi console của app |
| Round 3 — Playwright MCP | spring-next: bấm đúp đăng ký, 390px không tràn, access token mất thì tự làm mới, hai tab, đăng xuất ở tab này thì tab kia đòi đăng nhập, lần thử thứ 11 `429`, mật khẩu Unicode, `415`, không lỗi JS |

**Bug tìm được, đã sửa (đều có test trong repo, đỏ trước khi sửa):**

1. Spring + Sentry: `SentryReportingTest` gọi `/api/items` chưa đăng nhập nên `401`.
2. Spring: surrogate lẻ (`\ud800`) trong mật khẩu làm API trả `500`; nay `400`. FastAPI đã trả `400` sẵn (thêm test chống hồi quy). Go đổi thành U+FFFD nên không lỗi.

**Test một lần fail:** ở lần chạy đầu của gin-next trên compose, spec `forms` (light) hết 30 giây, trang đứng ở "Loading…". Chạy lại 9 lần (5 lần tạo lại stack) và hai lần `exercise-project.sh` đều PASS; chưa tìm được nguyên nhân.

**Chưa kiểm:** CI trên GitHub (chưa push); HTTPS và server thật; `add auth` trên project sinh bởi bản đã phát hành; surrogate lẻ trên NestJS.

**Vận hành:**

- Biến như M1: `JWT_SECRET` (tối thiểu 32 byte), `AUTH_REGISTRATION`.
- Migration mới: `auth_sign_in.py` (Alembic), `V2__auth.sql` (Flyway), `00002_auth.sql` (goose), tạo bảng `users`, `refresh_tokens`.
- Sau `add auth`: FastAPI cần `uv lock`, Gin cần `go mod tidy` (CLI in sẵn trong bước tiếp theo).
- IP cho giới hạn đăng nhập lấy từ proxy: API phải đứng sau Caddy hoặc load balancer. Stack dev qua Next.js chuyển nguyên header của client, chỉ bind `127.0.0.1`.

**Review độc lập M2 (2026-12-26):** 7 phát hiện, đều đúng và đã sửa.

| # | Phát hiện | Xử lý |
|---|---|---|
| 1 | Gin: `add auth` → `go mod tidy` → `add sentry` conflict ở `go.mod` | Chèn dependency Sentry ở đầu khối `require` |
| 2 | FastAPI: model `users` trong package con hoặc trong migration không bị từ chối | Quét đệ quy, gồm cả `migrations/versions` |
| 3 | Spring: DB sập thì route công khai kèm cookie trả `500`, lỗi không qua handler | Route công khai không tra DB; lỗi trong filter đi qua `ApiExceptionHandler` |
| 4 | Băm mật khẩu tốn bộ nhớ, không giới hạn số lần đồng thời (FastAPI 64 MiB, Spring, Gin) | FastAPI dùng 19 MiB/t=2/p=1; cả ba chỉ băm 4 mật khẩu cùng lúc |
| 5 | Chưa kiểm app dừng khi thiếu `JWT_SECRET` (C-API-15) | Thêm test khởi động cho ba backend |
| 6 | Alembic merge revision viết nhiều dòng bị coi là nhiều head | Đọc hết tuple |
| 7 | Gin checkout CRLF bị báo "tự làm xác thực" | Chấp nhận `\r\n` |

Thêm C-ADD-AUTH-12 cho Spring, kiểm dạng lỗi `403`/`429`, `415` trên `/api/items` (Spring).

**Sau sửa:** CLI 1570/1570, coverage 98,52% lines / 92,96% branches, lint và typecheck sạch. `exercise-project.sh` qua đường `add auth` PASS cho cả ba backend; biến thể Sentry PASS; unit Spring 97/97, FastAPI 94 pass/2 skip. Round 2 và 3 không chạy lại sau các sửa này.

**Còn thiếu so với ma trận:** C-UPD-02/03 (`update` sau `add auth`) mới có cho NestJS; C-ADD-AUTH-13 chưa có case người dùng tự thêm dependency cho ba backend mới.

### M3 — Vue, Nuxt, Expo, AWS (branch `feat/auth-vue-expo`, xếp chồng trên `feat/auth-backends`)

**Đã làm:**

- Pack chung `auth-web` (lời gọi API, làm mới phiên, fixture và spec Playwright, chữ i18n); `auth-web-react` và `auth-web-vue` chỉ còn màn hình và gate.
- Pack `auth-expo`: Bearer + `expo-secure-store` (`~58.0.4`), màn đăng nhập, đăng xuất ở chân màn hình; Expo web (dev) giữ token trong bộ nhớ.
- Pack `auth-aws-terraform`: `JWT_SECRET` sinh bằng `ephemeral random_password`, ghi write-only vào Secrets Manager, biến `jwt_secret_version` và `auth_registration`; runbook AWS en/vi.
- `add auth` chạy được trên Vue, Nuxt, project có mobile và target `aws-ecs`; `add mobile expo` và `add deploy aws-ecs` không còn bị từ chối trên project đã có auth.
- CI `scaffold-e2e`: thêm `nest-next-no-auth`, `terraform (nest-next-aws-no-auth)`, `upgrade (add-auth)`, `upgrade (update-no-auth)`; `upgrade (add)` thêm mobile vào project có auth.

**Khác với plan:**

- `add-auth` trong CI scaffold bằng CLI hiện tại với `auth: none`, không build CLI của commit M0: M0 chưa từng phát hành riêng.
- `update-no-auth` chỉ kiểm file và việc từ chối, không chạy lại project cũ (job `upgrade (update)` đã làm việc đó).

**Kết quả test (2026-12-27):**

| Phần | Kết quả |
|---|---|
| Round 1 — CLI | 1580/1580 (100%); coverage 98,52% lines, 97,09% statements, 92,92% branches, 98,59% functions; lint, typecheck sạch |
| Không auth | Output của project `auth: none` giống `HEAD` từng byte (3892 file, gồm AWS, Sentry, i18n), so trước khi sửa theo review; phần sửa sau đó chỉ thêm placeholder rỗng khi không có auth |
| Round 1 — project sinh ra | `exercise-project.sh` PASS (cục bộ: DB test cổng 5443, không `--with-deps`): nest-vue (vi/en), nest-nuxt, nest-next-expo (Sentry, vi), gin-nuxt-expo (Sentry). Sau khi sửa theo review chạy lại nest-vue và nest-next-expo: PASS |
| Coverage project | nest-vue: API 99,04% lines, web 96,72% lines (80/80); nest-next-expo: API 99,04%, web 95,55% (72/72), mobile 100% lines (50/50) |
| Terraform | `fmt`, `validate`, `test` 17/17 (Terraform và OpenTofu), tflint, trivy; `aws-deploy-e2e.sh` PASS, gồm case chưa `apply` thì từ chối deploy |
| `update` từ `0.14.2` | Không có gì của auth; `add auth` bị từ chối, không đổi file |
| Round 2 — Claude in Chrome | nest-vue: tạo tài khoản, thêm item, tải lại, đổi ngôn ngữ, đăng xuất, sai mật khẩu; JavaScript không đọc được cookie; không lỗi console của app |
| Round 3 — Playwright MCP | nest-nuxt: bấm đúp một request, 320px không tràn, hai tab một lần refresh, đăng xuất lan sang tab kia, email trùng `409`, dùng lại refresh token thu hồi family, lần thử 11 `429`, URL lạ `404` |

**Review độc lập M3:** 7 phát hiện, đã sửa cả.

| # | Phát hiện | Xử lý |
|---|---|---|
| 1 | `add auth` trên AWS không nhắc `terraform apply`, deploy sau đó hỏng giữa chừng | Thông báo riêng cho `aws-ecs`, runbook, `aws-deploy.sh` dừng trước snapshot khi task definition thiếu `JWT_SECRET` |
| 2 | Không test nào kiểm api nhận `JWT_SECRET`, `AUTH_REGISTRATION` | Thêm assertion Terraform |
| 3 | Lỗi "chưa đăng xuất được" còn lại sau khi phiên kết thúc (React, Vue, Expo) | Xoá khi phiên kết thúc, có test |
| 4 | Expo: ghi SecureStore lỗi làm mất refresh token mới | Giữ trong bộ nhớ, có test |
| 5 | CI không kiểm project `auth: none` sạch auth; Terraform không auth không còn được kiểm | Thêm kiểm và một dòng ma trận |
| 6 | Lỗi đăng nhập của Vue thiếu màu lỗi | `variant="destructive"` |
| 7 | Plan chưa cập nhật | Mục này |

**Chưa kiểm:** CI trên GitHub cho các dòng mới; Expo trên máy thật hoặc giả lập; AWS và HTTPS thật; FastAPI và Spring với web Vue (CI chạy).

**Vận hành:**

- AWS, project đang chạy mới thêm auth: `terraform apply` mọi môi trường **trước** bản phát hành đầu tiên có auth.
- Đổi `JWT_SECRET` trên AWS: tăng `jwt_secret_version`, apply, deploy. Đóng đăng ký: `auth_registration = "closed"`.
- App mobile có thêm dependency `expo-secure-store`: bản build cũ cần build lại.

### M4 — skill, eval, tài liệu (branch `feat/auth-docs`, xếp chồng trên `feat/auth-vue-expo`)

**Đã làm:**

- Skill: `dev-workflow` dùng `add auth self-jwt` thay vì viết tay (không dùng khi manifest chọn nhà cung cấp khác hoặc dự án đã có xác thực riêng); `scaffold`, `backlog/slicing`, `next/transitions` biết đăng nhập đã được dựng; `dev-test-matrix` có `references/auth-cases.md`.
- `agent-rules` en/vi: cùng quy tắc, gói trong giới hạn 40 dòng.
- Eval `C-EVAL-AUTH-01..03` (`dev-workflow-add-auth`, `-other-provider`, `-own`).
- README en/vi mục Đăng nhập; CHANGELOG ghi đúng phạm vi sau M3.
- Test lấp hai chỗ còn thiếu từ M2: `C-UPD-02/03` cho FastAPI, Spring, Gin; `C-ADD-AUTH-13` giữ dependency của người dùng ở ba backend này.

**Kết quả (2026-12-27):**

| Phần | Kết quả |
|---|---|
| CLI | 1586/1586 (100%); coverage 98,52% lines, 97,09% statements, 92,88% branches, 98,59% functions; lint, typecheck, build sạch |
| Test hook | 328/328 |
| Test validator | 31/31; `validate.sh` đạt (gitleaks chạy riêng bằng Docker trên `plugins/`: không phát hiện gì) |
| Eval (`claude plugin eval`, không baseline) | `add-auth` 2/2, `-other-provider` 2/2, `-own` 3/3 sau khi sửa câu chữ skill |

Eval `-own` lúc đầu trượt 1/1 rồi 1/2: agent không ghi đè code, nhưng khuyên thay bằng module hoặc không nói vì sao module không áp dụng. Skill đã được viết rõ hai điểm đó. Eval có tính ngẫu nhiên, vài lần chạy không bảo đảm lần nào cũng đạt.

**Không làm:** round 2, round 3 và review độc lập riêng cho M4, vì không đổi code của CLI hay của project sinh ra (chỉ skill, rules, tài liệu và test).

**Điểm cần chú ý:**

- FastAPI: dependency người dùng thêm đúng chỗ pack chèn (ví dụ giữa `alembic` và `fastapi`) sẽ thành xung đột, `add` đánh dấu và thoát mã `2`.
- Phiên bản plugin và CLI chưa tăng; chưa phát hành (`0.15.0` đang giữ). Trước khi phát hành nên chạy lại toàn bộ eval.

