# Plan: Giai đoạn 6a — Module auth (`add auth self-jwt` + scaffold có auth)

- **Trạng thái:** Đã duyệt 2026-12-14 (Q1–Q6 theo đề xuất, xem mục 7). Chưa triển khai. Cập nhật 2026-12-15: làm sau 6g, 6h và 6k (`plan-phase-6k-i18n.md`), phát hành `0.18.0`; đã chốt Q7
- **Ngày tạo:** 2026-12-14
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 7, giai đoạn 6: "`add` cho các module chưa có stack pack (auth, cache, queue…)")
- **Plan trước:** [`plan-phase-4b.md`](plan-phase-4b.md) (cơ chế `add`, ghép 3 chiều, `tracked`/`seed`), [`plan-phase-3b.md`](plan-phase-3b.md) (bảng pack, Sentry theo từng stack: khuôn gần nhất)
- **Làm sau:** [`plan-phase-6g-web-ui.md`](plan-phase-6g-web-ui.md) (`0.15.0`), [`plan-phase-6h-backend-foundation.md`](plan-phase-6h-backend-foundation.md) (`0.16.0`), [`plan-phase-6k-i18n.md`](plan-phase-6k-i18n.md) (`0.17.0`); phần dùng lại ở mục 3.8
- **Ma trận test:** [`test-matrix-phase-6-auth.md`](test-matrix-phase-6-auth.md)
- **Cỡ task:** **L** — chạm quyền truy cập, migration DB, secret và pipeline deploy. Mỗi mốc phải qua review độc lập (`dev-review`).

## 1. Mục tiêu

Dự án sinh ra có đăng nhập chạy được, test được, deploy được trên mọi backend T1, thay vì để AI tự viết auth từ backlog:

```bash
npx cc-ai-stack@latest add auth self-jwt --dry-run   # dự án scaffold từ 0.17.0, chưa dựng auth
npx cc-ai-stack@latest add auth self-jwt --yes
pnpm install && pnpm db:up && pnpm test && pnpm test:e2e && pnpm e2e
```

**Xong khi:**

1. `scaffold` một dự án mới có `auth: self-jwt` + backend T1 sinh luôn module auth (không còn nằm ở danh sách `later`).
2. `add auth self-jwt` trên dự án scaffold bằng `0.16.x`, hoặc bản mới hơn với `auth: none`, cho kết quả tương đương scaffold mới (file chưa bị sửa giống hệt), giống tiêu chí của `add sentry` ở 4b.
3. `scaffold-e2e` hằng đêm xanh với mọi biến thể ở mục 3.7 (lint, typecheck, unit + coverage, `test:e2e` API, Playwright có đăng nhập, compose up).
4. `update` **không** thêm biến/secret/file auth vào dự án chưa bật auth pack (xem 3.2 — rủi ro lớn nhất).
5. Unit test `cli/` 100% pass, coverage giữ quanh 98% lines / 92% branches; README hai bản, CHANGELOG, mục 11; phát hành CLI + `cc` `0.18.0` qua workflow 4a.

**Ngoài phạm vi (đề xuất):** `self-session` và các nhà cung cấp ngoài (Better Auth, Auth.js, Keycloak, Clerk, Auth0, Supabase, Firebase, Cognito) — vẫn do AI dẫn dắt qua `dev-workflow`; quên mật khẩu / xác minh email (cần gửi mail); OAuth/social login; phân quyền theo vai trò (RBAC); 2FA; `add auth` trên dự án `adopt`; `add cache/queue/...` (plan riêng 6b nếu cần).

## 2. Hiện trạng (đã khảo sát 2026-12-14)

| Chỗ | Hiện trạng | Ảnh hưởng |
|---|---|---|
| `cli/assets/presets/*.yaml` | **Cả 9 preset** đều `auth: self-jwt`; catalog mặc định `self-jwt`, mức T1 cho `self-jwt`, `self-session` | `add auth self-jwt` theo kiểu "đổi field manifest" sẽ luôn trả "đã có" → cần trạng thái "đã khai báo, chưa dựng" (3.2) |
| `cli/src/scaffold/plan.ts` | `auth` nằm trong `optional` → chỉ in ở `later`, không pack nào | Thêm pack auth vào `packs`, bỏ `auth` khỏi `later` khi được hỗ trợ |
| `cli/src/scaffold/stacks.ts` | `BackendPack.sentry`, `WebPack.sentry` theo từng stack | Thêm `auth` cùng khuôn |
| `cli/src/update/modules.ts` | `MODULES`: sentry, mobile, deploy, agent, dependency-bot; `codeChange` từ chối dự án `adopt`/chưa scaffold | Thêm `auth: ['self-jwt']`; kiểu `Change` cần cho phép "không đổi manifest" |
| `cli/src/commands/add.ts` `followUp` | In lệnh `pnpm install`, biến môi trường cho sentry/mobile | Thêm `JWT_SECRET` (+ lệnh migrate) cho auth |
| Web: `web-common/overlay/src/items/api.ts` | Gọi `/api/...` **cùng origin** (dev server và production đều proxy `/api`) | Dùng được cookie `httpOnly` + `SameSite=Lax`, không cần CORS cho web |
| Expo | Gọi API khác origin (`CORS_ORIGINS`) | Không dùng cookie được → cần Bearer (câu hỏi Q3) |
| `web-e2e/overlay/e2e/smoke.spec.ts` | 3 test thêm item không đăng nhập | Phải đăng nhập trước (fixture `storageState`) |
| Skill `backlog/references/slicing.md` | "auth đã khai báo nhưng chưa dựng là task sớm" | Đổi: với `self-jwt` + backend T1, auth đã có sẵn → backlog chỉ ghi phần mở rộng (quên mật khẩu, vai trò…) |
| Skill `scaffold`, `dev-workflow` ("Modules the CLI adds"), `next/references/transitions.md` | Chưa nhắc auth | Thêm `add auth self-jwt` |
| `.github/workflows/scaffold-e2e.yml` | Ma trận 19 biến thể theo preset | Biến thể mặc định tự có auth (vì preset là `self-jwt`); thêm job `add auth` |

**Hệ quả lớn:** khi bật pack auth trong scaffold, **mọi dự án mới** từ 0.18.0 có màn đăng nhập (vì preset mặc định `self-jwt`). Đây là thay đổi hành vi mặc định — ghi rõ trong CHANGELOG.

## 3. Thiết kế

### 3.1 Phương án và lựa chọn

| Phương án | Ưu | Nhược | Kết luận |
|---|---|---|---|
| **A. Pack theo stack** (như Sentry): `auth-<backend>` ×4 + `auth-web-react`, `auth-web-vue` (+ Expo), dùng chung trong `scaffold` và `add` | Đã kiểm thử, lặp lại được, `add` = scaffold với cùng cơ chế 4b | Nhiều pack nhất (≈7–8), phải giữ hợp đồng API giống nhau | **Chọn** |
| B. `add auth` chỉ ghi manifest + giao `dev-workflow` cho AI viết | Rẻ | Không thêm giá trị so với hiện tại; kết quả không lặp lại, khó kiểm thử bảo mật | Loại |
| C. Dùng thư viện auth có sẵn (Better Auth) cho mọi stack | Ít code tự viết | Better Auth chỉ cho TS; FastAPI/Spring/Gin vẫn phải tự làm | Loại cho v1; để AI dẫn dắt |

### 3.2 Trạng thái "đã khai báo" và "đã dựng"

Field `auth` trong manifest giữ nguyên ý nghĩa (lựa chọn của dự án). Việc **đã dựng pack** ghi riêng trong `.claude-stack/managed.json`: thêm `modules: ["auth"]` (mảng, mặc định rỗng khi đọc file cũ; không đổi `schemaVersion` manifest).

- `scaffold` (dự án mới): `auth: self-jwt` + backend có `auth` pack → dựng và ghi `modules: ["auth"]`.
- `planScaffold(manifest, { built })`: pack auth chỉ vào danh sách khi `built` chứa `auth` **hoặc** đang scaffold lần đầu. `update` truyền `built` từ `managed.json` → dự án cũ (scaffold < 0.18.0) **không** nhận `JWT_SECRET`, compose env hay migration auth qua `update` (C-UPD-01).
- `add auth self-jwt`:
  - `modules` đã có `auth` → "đã có", exit 0.
  - `auth` ≠ `self-jwt` và ≠ `none`/`auto` → từ chối (`add.taken`).
  - `auth` là `none`/`auto` → đổi manifest thành `self-jwt` + dựng.
  - `auth` đã là `self-jwt` → không đổi manifest, chỉ dựng (kiểu `Change` thêm `edit` tuỳ chọn).
  - Có dấu hiệu auth tự viết (`apps/api/src/auth/`, `app/auth/`, `internal/auth/`, `**/security/` của Spring, hoặc dependency `@nestjs/jwt`, `pyjwt`, `jjwt`, `golang-jwt` trong app api) → từ chối `add.authExists`, gợi ý `dev-workflow` (C-ADD-AUTH-05).
  - Thiếu phần nền của 6g, 6h hoặc 6k (scaffold trước `0.17.0`) → từ chối `add.authFoundation`, liệt kê phần còn thiếu, gợi ý `dev-workflow` (Q7, C-ADD-AUTH-12). Danh sách file nền cho từng stack chốt ở M1.
  - Dự án `adopt` / chưa scaffold / stack chưa có pack → từ chối như `codeChange` hiện có.

### 3.3 Hợp đồng API (giống nhau ở 4 backend)

| Endpoint | Vào | Ra | Ghi chú |
|---|---|---|---|
| `POST /auth/register` | `{ email, password }` | `201 { id, email }` + đặt cookie | email chuẩn hoá chữ thường, trim; mật khẩu 8–128 ký tự; trùng email → `409` |
| `POST /auth/login` | `{ email, password }` | `200 { id, email }` + đặt cookie | sai email **hoặc** mật khẩu → cùng `401`, cùng thông điệp, cùng thời gian xấp xỉ (vẫn hash khi email không tồn tại) |
| `POST /auth/refresh` | cookie refresh | `204` + cookie mới | **xoay vòng**: refresh cũ bị thu hồi; dùng lại refresh đã thu hồi → thu hồi cả "family", `401` |
| `POST /auth/logout` | cookie | `204`, xoá cookie | thu hồi refresh hiện tại; gọi khi chưa đăng nhập vẫn `204` |
| `GET /auth/me` | cookie / Bearer | `200 { id, email }` / `401` | |
| `GET/POST /items` | | như cũ | **cần đăng nhập** → `401` nếu không (Q2 về sở hữu item) |
| `GET /health` | | như cũ | vẫn công khai (healthcheck deploy) |

- **Access token:** JWT HS256, hạn 15 phút, `sub` = user id, kiểm `exp`, `iss`, thuật toán cố định (chặn `alg: none`). Cookie `access_token`: `HttpOnly; SameSite=Lax; Path=/api; Secure` khi production.
- **Refresh token:** chuỗi ngẫu nhiên 32 byte, **lưu hash SHA-256** trong bảng `refresh_tokens` (`id, user_id, token_hash, family_id, expires_at, revoked_at, created_at`), hạn 14 ngày. Cookie `refresh_token`: `HttpOnly; SameSite=Strict; Path=/api/auth`.
- **Mật khẩu:** Argon2id (Node `@node-rs/argon2` bản prebuilt, Python `argon2-cffi`, Java Spring Security `Argon2PasswordEncoder` + BouncyCastle, Go `golang.org/x/crypto/argon2`). Không log mật khẩu/token.
- **CSRF:** cookie `SameSite` + endpoint ghi chỉ nhận `application/json` (form HTML không gửi được JSON cùng origin). Spring: tắt CSRF mặc định của Spring Security có chủ đích, ghi comment lý do.
- **Giới hạn thử đăng nhập:** bộ đếm trong bộ nhớ theo `ip + email`, 10 lần / 15 phút → `429` (Q4). Ghi rõ giới hạn: không chia sẻ giữa nhiều instance (AWS ECS > 1 task).
- **Bảng `users`:** `id, email (unique, lower), password_hash, created_at`.
- **Bí mật:** `JWT_SECRET` (≥ 32 byte) bắt buộc; thiếu hoặc quá ngắn → app **không khởi động** (fail fast) ở production; dev/test có giá trị mặc định trong `.env.example`.

### 3.4 Pack theo stack

| Pack | Nội dung chính | Migration |
|---|---|---|
| `auth-nestjs` | `src/auth/` (module, controller, service, guard JWT toàn cục với `@Public()` cho `/health`, `/auth/*`), sửa `app.module.ts`, `env.ts`, test unit + e2e Supertest | Prisma: model `User`, `RefreshToken` trong `schema.prisma` + `prisma/migrations/2026…_auth/` |
| `auth-fastapi` | `app/auth/` (router, dependency `current_user`, service), sửa `main.py`, settings, pytest | Alembic revision `auth` |
| `auth-spring` | `security/` (SecurityFilterChain, filter JWT, controller), sửa `pom.xml`, JUnit + MockMvc | Flyway `V2__auth.sql` |
| `auth-gin` | `internal/auth/` (handler, middleware, service), sửa router, `go test` | goose `00002_auth.sql` |
| `auth-web-react` (Next.js, React + Vite) | `src/auth/` (`api.ts`, `AuthGate`, form đăng nhập/đăng ký, nút đăng xuất), tự gọi `/auth/refresh` một lần khi gặp `401` rồi thử lại; Vitest | |
| `auth-web-vue` (Vue + Vite, Nuxt) | Tương tự, Vue | |
| `auth-expo` | Màn đăng nhập, lưu token bằng `expo-secure-store`, gửi `Authorization: Bearer` | |
| Hạ tầng (`infra-vps-compose`, `infra-aws-terraform`, `ci-github`) | `JWT_SECRET` trong `.env*.example`, `docker-compose.prod.yml`, secret SSM của ECS, env CI e2e; `docs/runbook-deploy.md` thêm cách sinh và xoay vòng secret | |

Thứ tự áp pack: sau pack backend/ORM và web, **trước** Sentry (Sentry sửa cùng `app.module.ts`/`main.py`), để ghép 3 chiều có thứ tự cố định.

Migration chỉ **thêm bảng**, không sửa bảng `items` (Q2: item dùng chung, không gắn chủ sở hữu) → `add auth` an toàn với dữ liệu sẵn có.

### 3.5 Thay đổi CLI

| File | Việc |
|---|---|
| `cli/src/scaffold/stacks.ts` | `BackendPack.auth: { pack, values }`, `WebPack.auth: { pack }`, mobile tương tự |
| `cli/src/scaffold/plan.ts` | nhận `built`; thêm pack auth; bỏ `auth` khỏi `optional` khi đã hỗ trợ; `values` cho placeholder (`API_AUTH_DEPENDENCY`, env compose) |
| `cli/src/update/modules.ts` | `MODULES.auth = ['self-jwt']`; logic 3.2; `edit` tuỳ chọn |
| `cli/src/update/add.ts`, `apply.ts`, `cli/src/fs/managed*` | đọc/ghi `modules` trong `managed.json` |
| `cli/src/commands/add.ts` `followUp` | in `pnpm install`, lệnh migrate theo backend, biến `JWT_SECRET` |
| `cli/src/commands/scaffold.ts` | ghi `modules: ["auth"]` khi dựng |
| `cli/src/i18n/{en,vi}.json` | khoá mới `add.authExists`, `add.authFoundation`, mô tả module |
| `cli/src/catalog/catalog.ts` | `self-session` chuyển từ `t1` sang `t2` (Q5); nhãn `self-jwt` giữ ★ |
| `cli/assets/stacks/ownership.json` | file auth trong `apps/*/src` là `seed` (của người dùng sau khi tạo) |

### 3.6 Skill và tài liệu

- `scaffold/SKILL.md`: auth `self-jwt` được dựng sẵn; nhà cung cấp khác vẫn do AI dẫn dắt.
- `dev-workflow` mục "Modules the CLI adds": thêm `add auth self-jwt`.
- `backlog/references/slicing.md`: auth đã dựng bởi pack thì không tạo task "làm đăng nhập", chỉ task mở rộng.
- `next/references/transitions.md`: dòng sau `add auth` → `pnpm install`, migrate, đặt `JWT_SECRET` production qua `/cc:infra`.
- `dev-test-matrix/references/`: thêm danh sách case bảo mật auth dùng chung (dùng lại cho dự án chọn nhà cung cấp khác).
- README hai bản, CHANGELOG (ghi rõ: dự án mới mặc định có đăng nhập).
- Mỗi skill sửa có eval mới (≥ 3 prompt: nên gọi `add auth`, không nên gọi khi `auth: clerk`, ca biên dự án đã tự viết auth, dự án scaffold trước `0.17.0`).

### 3.7 Ma trận `scaffold-e2e`

Biến thể có sẵn tự có auth (preset `self-jwt`). Thêm:

- `add-auth-nest-next`: scaffold `nest-next-pg` bằng CLI `0.17.0` đã phát hành → `add auth self-jwt` bằng CLI mới → toàn bộ kiểm tra (C-E2E-ADD-AUTH).
- `update-no-auth`: scaffold bằng 0.13.0 → `update` bằng CLI mới → không có file/biến auth (C-UPD-01). Giữ bản cũ ở đây có chủ đích. Chạy thêm `add auth` trên dự án này → bị từ chối, không đổi file nào (C-ADD-AUTH-12).
- Đảm bảo mỗi pack auth được build ít nhất một lần: nest+next, nest+vue, fastapi+vite, spring+nuxt, gin+next, nest+next+expo.
- Biến thể `auth: none` (từ một preset, ghi đè field) để chắc không sinh gì về auth.

### 3.8 Dùng lại từ 6g và 6h (thêm 2026-12-15)

Khảo sát ở mục 2 làm trước 6g, 6h và 6k; khảo sát lại các file này khi bắt đầu M1.

| Phần có sẵn | Auth dùng thế nào |
|---|---|
| `src/lib/api.ts`, `ApiError` (6g) | Tự refresh khi gặp `401` đặt ở đây, thay vì trong `src/auth/api.ts`. Nhiều request cùng gặp `401` thì chỉ refresh một lần |
| Form và component (6g) | Màn đăng nhập, đăng ký dùng `react-hook-form` hoặc `@tanstack/vue-form` với zod, cùng component của màn mẫu. `frontend.forms: none` thì dùng form thường |
| Định dạng lỗi (6h) | `401`, `403`, `409`, `429` theo cùng định dạng, thêm vào bộ test hợp đồng chung |
| Kiểm biến môi trường (6h) | `JWT_SECRET` kiểm ở cùng chỗ; báo tên biến, không in giá trị |
| Log và `requestId` (6h) | Đăng nhập sai và dùng lại refresh cũ có ghi log kèm `requestId`; không ghi email, mật khẩu, token |
| Phân trang (6h) | `GET /items` giữ `{ items, nextCursor }`, chỉ thêm yêu cầu đăng nhập |

Màn Expo làm ở M3: nếu 6i chưa xong thì dùng form hiện có của mobile.

## 4. Mốc triển khai

| Mốc | Việc | Đầu ra | Ước lượng |
|---|---|---|---|
| **M1** | Hợp đồng API (tài liệu trong pack), `managed.json.modules`, `planScaffold(built)`, `modules.ts`/`add.ts`; `auth-nestjs` + Prisma + `auth-web-react`; e2e Playwright có đăng nhập; hạ tầng VPS + CI. **Review độc lập** | Preset nest-next/nest-react xanh; `add auth` trên nest-next | 4,5 ngày |
| **M2** | `auth-fastapi`, `auth-spring`, `auth-gin` + migration; biến thể e2e. **Review độc lập** | Mọi backend xanh | 4,5 ngày |
| **M3** | `auth-web-vue` (Vue, Nuxt), `auth-expo`, Terraform/ECS secret, job `update-no-auth`, `add-auth-*` | Toàn ma trận xanh | 3,5 ngày |
| **M4** | Skill, transitions, eval, README, CHANGELOG, mục 11; round 2–3; RC `0.18.0-rc.0` lên `next` rồi `0.18.0` (khi bạn đồng ý) | Phát hành | 1,5 ngày |

Tổng ≈ **14 ngày**. Mỗi mốc một PR.

## 5. Kiểm thử

Theo [`test-matrix-phase-6-auth.md`](test-matrix-phase-6-auth.md) và 3 round của `~/.claude/CLAUDE.md`:

| Round | Việc |
|---|---|
| 1 — Unit/integration | A1–A2 CLI (modules, planScaffold, managed.json, followUp); test unit + e2e API trong từng pack (chạy trong A5) |
| 2 — Claude in Chrome | Trên dự án `nest-next-pg` vừa sinh: đăng ký → đăng nhập → thêm item → reload còn đăng nhập → đăng xuất; xem console, network, cookie flags |
| 3 — Playwright MCP | Trên `gin-nuxt` hoặc `spring-vue`: token hết hạn → refresh tự động, dùng lại refresh cũ → bị đăng xuất, 429 khi thử sai nhiều, màn hẹp 320px, nút đăng nhập bấm đúp |

Bug từ round 2–3 → thêm vào `web-e2e` của pack hoặc e2e API của backend.

## 6. Rủi ro và rollback

| Rủi ro | Giảm thiểu |
|---|---|
| `update` thêm `JWT_SECRET`/migration vào dự án cũ không có auth → deploy lỗi | `managed.json.modules` + `planScaffold(built)`; job C-UPD-01 hằng đêm |
| Dự án mới bị bắt đăng nhập ngoài ý muốn | CHANGELOG + màn tóm tắt `init` ghi "có đăng nhập"; chọn `auth: none` để bỏ |
| Lỗ hổng do 4 bản cài đặt lệch nhau | Một bộ e2e API dùng chung cho cả 4 backend (cùng file test HTTP, chạy qua Playwright `request`), case bảo mật ở ma trận |
| Argon2 cần build native (Node) | Dùng `@node-rs/argon2` prebuilt; thêm vào `allowBuilds` nếu cần; kiểm trên CI Linux + Docker Alpine/Debian |
| Rate limit trong bộ nhớ vô dụng khi nhiều instance | Ghi rõ trong runbook; ECS mặc định 1 task |
| Ghép 3 chiều xung đột ở `app.module.ts` khi cũng có Sentry | Thứ tự pack cố định; case C-ADD-AUTH-04 (add auth sau add sentry) |
| Deploy production thiếu `JWT_SECRET` | App fail fast + `followUp` in biến + transitions trỏ `/cc:infra` |

**Rollback:** `add auth` ghi trên nhánh `chore/cc-ai-stack-add-auth-self-jwt`, không commit → bỏ nhánh. Sau khi merge: migration chỉ thêm bảng, rollback bằng revert PR + migration down (Alembic/goose có down; Prisma/Flyway ghi lệnh `DROP TABLE` tay trong runbook). Bản CLI lỗi → `npm dist-tag` về 0.13.x như `docs/releasing.md`.

## 7. Quyết định (đã chốt 2026-12-14)

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Scaffold dự án mới có `auth: self-jwt` có dựng auth luôn không, hay chỉ khi chạy `add auth`? | **Dựng luôn** (đúng nghĩa field, `add` = scaffold) |
| Q2 | Item có thuộc về từng user không? | **Không** — chỉ yêu cầu đăng nhập, item dùng chung; tránh sửa bảng `items` và dữ liệu cũ |
| Q3 | Có làm màn đăng nhập Expo (Bearer + SecureStore) trong 6a không? | **Có**, API hỗ trợ cả cookie và Bearer ngay từ M1; màn Expo ở M3 (+1 ngày) |
| Q4 | Giới hạn thử đăng nhập trong bộ nhớ có đủ không? | **Đủ cho v1**, ghi giới hạn; Redis để 6b khi có `add cache` |
| Q5 | `self-session` (đang ghi T1 trong catalog nhưng chưa có pack) xử lý thế nào? | **Hạ xuống T2** trong catalog cho đúng thực tế (M1); pack làm sau nếu có nhu cầu |
| Q6 | Đăng ký tự do hay chỉ admin tạo user? | **Đăng ký tự do** (mẫu); tắt được bằng biến `AUTH_REGISTRATION=closed` (`/auth/register` → `403`), có trong `.env.example` và runbook |
| Q7 | Dự án scaffold trước `0.17.0` không có phần nền của 6g, 6h và 6k, `add auth` xử lý thế nào? (chốt 2026-12-15) | **Từ chối**, không ghi gì, báo phần còn thiếu và gợi ý `dev-workflow`. Nhận biết bằng file nền có mặt hay không, không dựa vào số phiên bản. Lý do: hỗ trợ cả dự án cũ thì mỗi pack auth phải có hai bản để test |

Còn mở: không.

## 8. Đã xác minh / giả định

- **Đã xác minh:** preset và catalog (`self-jwt` mặc định), `planScaffold` đưa `auth` vào `later`, khuôn pack Sentry, web gọi API cùng origin, Expo khác origin, cơ chế `add` 4b, ma trận `scaffold-e2e`.
- **Giả định (kiểm lại ở M1):** `@node-rs/argon2` chạy trên image Node hiện dùng; Spring Security + BouncyCastle không vượt ngưỡng bộ nhớ ECS 1 task; Nuxt proxy `/api` giữ nguyên header `Set-Cookie`.

## 9. Kết quả triển khai

_Chưa triển khai._
