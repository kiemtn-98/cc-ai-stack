# Plan: Giai đoạn 6h — Nền tảng backend: log, lỗi, phân trang, cấu hình

- **Trạng thái:** P0, P1 (PR #113), P2 (PR #114), P3 (PR 3) đã triển khai 2026-12-26; chưa phát hành
- **Ngày tạo:** 2026-12-15
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (giai đoạn 6)
- **Liên quan:** [`plan-phase-6g-web-ui.md`](plan-phase-6g-web-ui.md) (làm trước, có `ApiError` ở web), [`plan-phase-6-auth.md`](plan-phase-6-auth.md) (làm sau, dùng lại log và định dạng lỗi)
- **Cỡ task:** **L** (4 backend, đổi hợp đồng API), chia 3 PR, mỗi PR có review độc lập

## 1. Mục tiêu

Bốn backend (NestJS, FastAPI, Spring, Gin) trả lời giống nhau và tra được lỗi khi chạy thật.

**Xong khi:**

1. Mọi lỗi dưới `/api` có cùng một định dạng, được một bộ test chung kiểm trên cả bốn backend.
2. Mỗi request có mã riêng, nằm trong log và trong header trả về.
3. Danh sách lấy được hết dữ liệu theo từng trang; web và mobile dùng được.
4. Thiếu hoặc sai biến môi trường thì API dừng ngay lúc khởi động, báo đúng tên biến.
5. Bản deploy có header bảo mật cơ bản, cả VPS và AWS.

**Ngoài phạm vi:** giới hạn số request (đăng nhập đã có trong 6a), cache, queue, upload file, OpenTelemetry, gom log về một nơi, sinh kiểu từ OpenAPI, CSP đầy đủ cho script.

## 2. Hiện trạng (đọc code 2026-12-15)

| Chỗ | NestJS | FastAPI | Spring | Gin |
|---|---|---|---|---|
| Lỗi nhập liệu (400) | `statusCode`, `message[]`, `error` | Giống | Giống | Giống |
| Không tìm thấy (404), sai method (405) | Theo framework | Theo framework, chưa có handler | Theo framework, chưa có handler | 404 đúng định dạng |
| Lỗi 500 | Theo framework | Theo framework, chưa có handler | Theo framework, chưa có handler | Khi panic thiếu trường `error` |
| Log request | Không | Log mặc định của uvicorn | Không | JSON, có `method`, `path`, `status`, `ms` |
| Mã request | Không | Không | Không | Không |
| Danh sách | 50 bản ghi mới nhất, không lấy tiếp được | Giống | Giống | Giống |
| Biến môi trường | Chỉ kiểm `DATABASE_URL` | Thiếu `DATABASE_URL` thì lặng lẽ dùng `localhost` | Chưa khảo sát kỹ | Kiểm `PORT` và `DATABASE_URL` |

- **Header bảo mật:** `Caddyfile` có `nosniff` và `Referrer-Policy`. `nginx.conf` của React và Vue không có header nào; trên AWS không có Caddy nên thiếu cả hai.
- **Nơi phụ thuộc định dạng danh sách:** `src/items/api.ts` của web và mobile cùng test của chúng, test API từng backend, `openapi.yaml` của Gin, và `ci/deploy-e2e.sh` (đếm bằng `jq length`).
- Các ô "theo framework" là suy ra từ việc không có handler. P0 phải gọi thật để ghi lại trước khi sửa.

## 3. Quyết định thiết kế

### 3.1 Định dạng lỗi

Giữ định dạng đang có, vì web, test và cả bốn backend đã dùng cho lỗi 400:

```json
{ "statusCode": 404, "message": "Cannot GET /api/x", "error": "Not Found" }
```

- `message` là chuỗi, hoặc danh sách chuỗi với lỗi nhập liệu.
- Áp dụng cho 400, 404, 405, 413, 415, 500. Lỗi 500 luôn là `Internal server error`, không lộ stack hay câu SQL.
- `/api/health` giữ nguyên định dạng riêng.
- Không chuyển sang RFC 9457 (`application/problem+json`): chuẩn hơn, nhưng phải đổi mọi nơi đang dùng mà người dùng chưa thấy lợi ích.

### 3.2 Log và mã request

- Nhận `X-Request-Id` nếu khớp `^[A-Za-z0-9_-]{1,64}$`, nếu không thì tự sinh. Không tin giá trị lạ, để tránh chèn dòng log giả. Luôn trả lại trong header.
- Mỗi request một dòng: `time`, `level`, `msg`, `requestId`, `method`, `path`, `status`, `ms`. Log do code nghiệp vụ ghi trong request cũng có `requestId`.
- **Không ghi** query string, body, cookie, `Authorization`.
- `/api/health` chỉ ghi khi lỗi, vì được gọi liên tục.
- Container ghi JSON (`LOG_FORMAT=json` đặt trong Dockerfile); chạy ở máy thì ghi dạng dễ đọc.
- Pack Sentry gắn `requestId` làm tag.

| Backend | Cách làm | Gói mới |
|---|---|---|
| NestJS | Logger JSON có sẵn của NestJS, middleware và `AsyncLocalStorage` | Không |
| FastAPI | `logging` chuẩn với formatter JSON, `contextvars`, tắt access log của uvicorn | Không |
| Spring | Structured logging có sẵn của Spring Boot, filter và MDC | Không |
| Gin | Mở rộng `accessLog` hiện có | Không |

### 3.3 Phân trang

| Phương án | Ưu | Nhược | Chọn |
|---|---|---|---|
| **A. Con trỏ: `?limit=&cursor=` → `{ "items": [], "nextCursor": null }`** | Không lặp hay sót khi có bản ghi mới; nhanh với bảng lớn | Không nhảy tới trang bất kỳ | **Có** |
| B. Số trang: `?page=&size=` kèm tổng số | Hợp bảng quản trị | Lặp hoặc sót khi dữ liệu đổi; phải đếm tổng | Không; skill nêu khi cần |
| C. Giữ mảng, con trỏ nằm trong header | Không phá định dạng cũ | Dễ bị bỏ quên, khó thể hiện trong OpenAPI | Không |

- `limit` mặc định 20, tối đa 100. Ngoài khoảng hoặc `cursor` sai thì trả 400, không tự sửa.
- `cursor` là chuỗi client không tự suy diễn; bên trong là `id` cuối cùng, sắp xếp `id` giảm dần như hiện nay.
- Lấy `limit + 1` bản ghi để biết còn trang sau, không đếm tổng.
- Web và mobile có nút "Load more", dùng `useInfiniteQuery`.

### 3.4 Biến môi trường

- Một chỗ đọc cấu hình cho mỗi backend, kiểm lúc khởi động: `DATABASE_URL`, `PORT`, `CORS_ORIGINS`, `LOG_FORMAT`.
- FastAPI bỏ giá trị mặc định `localhost` của `DATABASE_URL`; chạy ở máy vẫn đọc từ `.env`.
- Thông báo lỗi nêu tên biến, **không in giá trị**, vì `DATABASE_URL` chứa mật khẩu.

### 3.5 Header bảo mật

| Header | Giá trị | Ghi chú |
|---|---|---|
| `Strict-Transport-Security` | `max-age=31536000` | Không thêm `includeSubDomains` hay `preload`: có thể làm hỏng subdomain còn chạy HTTP |
| `Content-Security-Policy` | `frame-ancestors 'none'; base-uri 'self'; object-src 'none'` | Chưa giới hạn script, vì Next.js và Nuxt chèn script vào trang; cần nonce và plan riêng |
| `X-Content-Type-Options`, `Referrer-Policy` | Như Caddy hiện nay | |

VPS đặt ở `Caddyfile`. AWS không có Caddy: React và Vue đặt ở `nginx.conf`, Next.js và Nuxt đặt ở cấu hình của framework. Chạy sau Caddy không được ra header trùng hai lần.

## 4. Các phần

| Phần | Nội dung | Đầu ra |
|---|---|---|
| **P0 Đo** | Gọi thật bốn backend với 404, 405, 415, 500 và ghi lại; kiểm logger JSON của NestJS và Spring ở phiên bản đang ghim; khảo sát cấu hình Spring | Chốt 3.1, 3.2, cập nhật plan |
| **P1 Lỗi và log** | Handler lỗi, mã request, log, kiểm biến môi trường, bộ test hợp đồng chung trong `web-e2e` | PR 1 |
| **P2 Phân trang** | 4 backend, web React và Vue, Expo, `openapi.yaml`, `ci/deploy-e2e.sh` | PR 2 |
| **P3 Header và skill** | Caddy, nginx, Next.js, Nuxt; `incident` hướng dẫn tra theo `requestId`; quy ước API trong `agent-rules`; README, CHANGELOG | PR 3 |
| **Phát hành** | `release-check`, RC lên `next` rồi bản chính | Cần bạn duyệt |

**Thời gian nếu tôi làm:** khoảng 3–4 giờ, ngang 6g. Phần viết chỉ chừng 20–30 phút; còn lại là cài gói, chạy test của bốn toolchain và chờ `scaffold-e2e`. Chưa gồm thời gian bạn duyệt từng PR.

## 5. Ảnh hưởng

| Vùng | File |
|---|---|
| Pack backend | `ts-nestjs`, `py-fastapi`, `java-spring`, `go-gin`, `pg-*`, `cors-*`, `sentry-*` của backend |
| Pack web, mobile | `web-common`, `web-common-vue`, `ts-expo`, `web-e2e`, `nginx.conf`, `next.config.ts`, `nuxt.config.ts` |
| Deploy | `Caddyfile`, Dockerfile của bốn backend, `ci/deploy-e2e.sh` |
| Plugin | `incident`, `agent-rules` |
| Test | Snapshot mọi preset, unit trong dự án sinh, `scaffold-e2e` |

**Dự án đã sinh:** code trong `apps/*/src` là `seed` nên `update` không đụng tới; API cũ giữ nguyên định dạng. `Caddyfile`, `nginx.conf` và Dockerfile là `tracked`, nên `update` sẽ mang theo header mới và `LOG_FORMAT`.

| Rủi ro | Cách xử lý |
|---|---|
| `frame-ancestors 'none'` chặn dự án cũ đang được nhúng iframe sau khi `update` | Ghi nổi bật ở CHANGELOG, kèm cách đổi |
| Trình duyệt nhớ HSTS một năm, khó quay lại HTTP | Chỉ gửi khi có `DOMAIN` (HTTPS); ghi trong runbook |
| Một backend cài lệch hợp đồng | Bộ test chung chạy trên cả bốn, không viết riêng từng bản |
| Log lộ dữ liệu cá nhân | Danh sách trường cố định, có test khẳng định không có query, cookie, `Authorization` |
| PR phân trang đổi nhiều pack cùng lúc | Tách riêng P2; backend, web, mobile phải vào cùng một PR |
| `requestId` mất khi FastAPI chạy hàm đồng bộ ở thread khác | Có test cho đúng trường hợp này |

## 6. Ma trận test

| ID | Case | Ưu tiên | Mức |
|---|---|---|---|
| ER-01 | 4 backend: 400, 404, 405, 415 cùng định dạng | P0 | e2e chung |
| ER-02 | Lỗi không lường trước: 500 đúng định dạng, không lộ stack, SQL hay thông điệp gốc | P0 | Unit từng backend |
| ER-03 | `/api/health` không đổi, kể cả khi DB chết | P0 | Unit, e2e |
| LG-01 | Không gửi mã: server tự sinh, header và log cùng một mã | P0 | Unit |
| LG-02 | Gửi mã hợp lệ: giữ nguyên. Mã quá dài, có xuống dòng, rỗng: sinh mã mới | P0 | Unit |
| LG-03 | Hai request đồng thời không lẫn mã | P0 | Unit |
| LG-04 | Log không có query, body, cookie, `Authorization` | P0 | Unit |
| LG-05 | Container ghi mỗi dòng là một JSON hợp lệ, cả khi có stack trace | P1 | `ci/deploy-e2e.sh` |
| LG-06 | Lỗi 500 có log kèm `requestId` và vẫn tới Sentry đúng một lần | P1 | Unit |
| PG-01 | 0, 1, đúng `limit`, `limit + 1` bản ghi: `items` và `nextCursor` đúng | P0 | Unit, e2e |
| PG-02 | Đi hết các trang: đủ bản ghi, không lặp, kể cả khi thêm bản ghi giữa chừng | P0 | e2e |
| PG-03 | `limit` bằng 0, âm, 101, chữ; `cursor` rác: 400 | P0 | e2e chung |
| PG-04 | Web và mobile: "Load more" hiện khi còn trang, ẩn khi hết, tải lỗi thì thử lại được | P0 | Unit |
| PG-05 | `smoke.spec.ts` hiện có vẫn đạt, không sửa assertion | P0 | e2e |
| EV-01 | Thiếu `DATABASE_URL`, `PORT` sai: dừng ngay, nêu tên biến, không in giá trị | P0 | Unit |
| EV-02 | Chạy ở máy với `.env` mặc định vẫn lên bình thường | P0 | CI |
| HD-01 | VPS và AWS: đủ header ở trang chủ và `/api`, mỗi header một lần | P1 | Unit, `ci/deploy-e2e.sh` |
| HD-02 | Không có `DOMAIN`: không gửi HSTS | P1 | `ci/deploy-e2e.sh` |
| HD-03 | `/api/docs` vẫn mở được | P1 | e2e |
| UP-01 | `update` dự án cũ: code trong `src` không đổi, API cũ vẫn chạy | P0 | Job `upgrade` |

Sau khi code xong: Claude in Chrome và Playwright MCP trên một dự án React và một dự án Vue; bug tìm thấy chuyển thành test trong repo.

## 7. Phương án lùi

Mỗi phần một PR, hoàn lại được riêng. Nếu phân trang (P2) vướng, P1 và P3 vẫn phát hành được vì không phụ thuộc nó.

## 8. Quyết định đã chốt (2026-12-15, theo đề xuất)

1. **Thứ tự và phiên bản:** làm sau 6g, phát hành `0.16.0`; 6k (`0.17.0`) rồi auth (6a) `0.18.0`.
2. **Phân trang:** dùng con trỏ (phương án A).
3. **Nhúng iframe:** chặn mặc định bằng `frame-ancestors 'none'`. Dự án cần nhúng thì tự mở; CHANGELOG ghi rõ cho dự án cũ chạy `update`.
4. **Pilot A7:** chạy tiếp với bản hiện có, không chờ phần này.

## 9. Kết quả PR 1 (P0 + P1), 2026-12-26

### 9.1 Kết quả đo (P0) và phần chốt thêm

| Request | NestJS | FastAPI | Spring | Gin |
|---|---|---|---|---|
| 404 | đúng định dạng | `{"detail"}` | `{timestamp,…}` | đúng |
| Sai method | 404 | 405, `{"detail"}` | 405, `{timestamp}` | 404 |
| `Content-Type` sai | 400 (form thì nhận, 201) | 400 | 415 | 400 |
| 500 | thiếu `error` | không có body JSON | `{timestamp,…}` | nhánh panic thiếu `error` |

- **3.1:** thống nhất định dạng; mã 404/405 và 400/415 giữ theo framework. Test hợp đồng chấp nhận cả hai.
- **3.2:** NestJS kế thừa `ConsoleLogger`, Spring dùng `StructuredLogFormatter` riêng để cùng tên trường `time`, `level`, `msg`.
- NestJS và FastAPI đặt phần nối log/lỗi ngoài `configure-app.ts` và `main.py`, vì `add mobile expo` thay hai file này trên dự án cũ.
- Gin vẫn cho `PORT=0` (test dùng cổng ngẫu nhiên); ba backend kia từ chối.

### 9.2 Việc đã làm

Định dạng lỗi, mã request, log một dòng mỗi request, `LOG_FORMAT`, kiểm biến môi trường cho cả bốn backend; tag `requestId` cho Sentry; `apps/web/e2e/api-contract.spec.ts`; kiểm log JSON trong `ci/deploy-e2e.sh`; CHANGELOG.

### 9.3 Test

- CLI: 1247 (vitest) + 328 (hook) + 30 (release) đạt; lint, typecheck, `validate` đạt (bỏ qua gitleaks vì máy không cài).
- Dự án sinh mới (5 tổ hợp, gồm Expo + Sentry): lint, typecheck, unit test, build đạt; e2e trên compose đạt 14–15 test mỗi dự án.
- Nâng cấp từ CLI trên `main` (4 backend): `update`, `add sentry`, `add mobile expo`, rồi typecheck, test, lint của API đạt. Phải tự giải quyết conflict ở `pnpm-workspace.yaml` (lỗi có sẵn, không do phần này).
- Round 2 (Claude in Chrome, React + NestJS) và round 3 (Playwright MCP, Vue + FastAPI) đạt; một lỗi tìm được (404 của NestJS lặp lại query string) đã thành test.
- Coverage: NestJS 97% dòng, FastAPI 98%, Spring 99%, Gin 91%.
- Review độc lập (`cc:independent-reviewer`): 7 phát hiện, đã sửa 6 (cờ bộ nhớ JVM bị mất trên bản deploy; unit test FastAPI cũ sau `add mobile expo`; kiểm `CORS_ORIGINS` lúc nạp cấu hình; tag Sentry cho `HTTPException(500)`; mã trạng thái không chuẩn; test health check thiếu một nửa); phát hiện còn lại là phần plan chưa commit.
- Sau khi sửa: sinh lại 5 dự án, lint, typecheck, test, build đạt.
- **Chưa test:** `ci/deploy-e2e.sh` chạy trên CI; bản AWS. Sau các sửa theo review không chạy lại e2e trên compose (CI chạy).

### 9.4 Lưu ý vận hành

- Dự án cũ: `update` chỉ mang Dockerfile và `.env.example` mới; code trong `apps/*/src` giữ nguyên nên API vẫn trả định dạng cũ.
- Không phải JSON trong log container: output migration của Prisma CLI (NestJS), và một dòng `Picked up JAVA_TOOL_OPTIONS` (Spring). Giữ biến này vì compose production và ECS chạy lệnh `java` riêng, không dùng `CMD` của image.
- NestJS vẫn nhận body `x-www-form-urlencoded`; cần xem lại khi làm auth (6a) vì liên quan CSRF.
- `cc-ai-stack add mobile expo` trên dự án FastAPI cũ mang theo cấu hình bắt buộc `DATABASE_URL`; pack CORS kèm `tests/conftest.py` đặt giá trị giả cho unit test.
- **Giới hạn của test (từ review độc lập):** LG-05 chỉ kiểm một dòng log trên bản deploy; job `upgrade` chỉ chạy NestJS.

## 10. P2 — phân trang

### Đã làm
- `GET /api/items?limit=&cursor=` trả `{ items, nextCursor }` ở cả bốn backend; `limit` mặc định 20, tối đa 100; `cursor` là base64url của `id`, sai thì trả 400.
- Web React, Vue và Expo có nút "Load more" (`useInfiniteQuery`); trang sau tải lỗi thì giữ danh sách và cho bấm lại.
- App Expo đọc được cả API cũ trả mảng, vì `add mobile expo` thêm app vào dự án chưa có phân trang.
- `openapi.yaml` của Gin, `ci/deploy-e2e.sh`, `api-contract.spec.ts` (PG-03), `CHANGELOG.md`.

### Kết quả test
- Repo: vitest 1247/1247, hooks 328/328, release 30/30; lint, typecheck, validate đạt.
- Dự án sinh mới (5 tổ hợp): lint, typecheck, test, build đạt. NestJS 64 test (98,7% dòng), FastAPI 69 (98,6%), web 37–48 test (100% dòng), Expo 17 (100%). Gin: package `items` 84,3%, `app` 91,2%.
- E2E trên compose và DB test, cả bốn backend: e2e của API (PG-02) và Playwright (PG-03, PG-05) đạt 100%.
- Round 2 (Claude in Chrome, React + NestJS): 20 → 40 → 51 mục, thêm mục sau trang cuối ra 52, không trùng.
- Round 3 (Playwright MCP, Vue + FastAPI): trang sau lỗi 502 rồi bấm lại; thêm mục khi đã tải hai trang; bấm Enter hai lần chỉ gửi một request; rộng 320px không tràn.
- Không chạy: app Expo trên máy ảo (chỉ có unit test), `ci/deploy-e2e.sh` (CI chạy).

### Lưu ý
- Đổi định dạng của `GET /api/items`: chỉ dự án mới. `update` không sửa `src`.
- Thử e2e trên máy phải đặt cổng trong `DATABASE_URL_TEST` trùng `DB_TEST_PORT`, nếu không test trỏ vào cổng 5433 mặc định.
- Review độc lập: 5 phát hiện, sửa 3 (`CHANGELOG.md` dính dòng; test hợp đồng không kiểm `nextCursor`; Spring nhận `limit=`). Còn hai giới hạn của job `upgrade`, có từ trước: không khẳng định `apps/*/src` giữ nguyên sau `update`; "Expo đọc được API cũ" chỉ có unit test.

## 11. P3 — header bảo mật, skill, quy ước API

### Đã làm
- Bốn header ở `Caddyfile`, `nginx.conf` (React, Vue), `src/proxy.ts` (Next.js), plugin Nitro (Nuxt). HSTS chỉ khi HTTPS. Caddy dùng `>` để thay header của tầng dưới, nên không gửi hai lần.
- `incident`: tra một request lỗi theo `requestId`. `agent-rules/implement.md`: quy ước cho endpoint mới. README, CHANGELOG, `ci/deploy-e2e.sh` (HD-01, HD-02), e2e `security-headers.spec.ts`.

### Lệch so với plan
- **AWS:** ALB chuyển `/api/*` thẳng tới API, không qua web server (review độc lập phát hiện). Header cho `/api` đặt ở listener của ALB trong `alb.tf`. ALB không có thuộc tính cho `Referrer-Policy`, nên `/api` trên AWS thiếu header này; trang web vẫn có.
- Next.js bỏ header của `headers()` ở đường `/api` được rewrite. Không ảnh hưởng production vì Caddy hoặc ALB xử lý `/api`; chỉ thiếu khi gọi thẳng web server (compose ở máy, dev). Từng thử chuyển sang `proxy.ts` rồi hoàn lại.

### Kết quả test
- Repo: vitest 1257/1257, hooks 328/328, release 30/30; lint, typecheck, validate đạt.
- Dự án sinh mới: lint, typecheck, test, build đạt; E2E trên compose 100% (19–20 test mỗi dự án); e2e với dev server của Next.js 17/17 (bỏ qua 3 test header), có một lần test trang 404 timeout ở lần biên dịch đầu, chạy lại đạt.
- `curl` trên bốn web server: mỗi header một lần ở `/`; HSTS chỉ có khi `X-Forwarded-Proto: https`. Qua Caddy: `DOMAIN=localhost` (TLS) có HSTS, `:80` không có, không header nào trùng.
- Round 2 (Claude in Chrome, Next.js): thêm mục, "Load more", nhúng trang vào `iframe` bị chặn, không có vi phạm CSP.
- Round 3 (Playwright MCP, Nuxt và Next.js): thêm mục, trang 404 và asset có header, Swagger UI trên NestJS + Next.js mở được.

### Lưu ý
- `frame-ancestors 'none'`: trang nào cần được nhúng phải sửa `Caddyfile` và cấu hình web.
- `update` chỉ mang `Caddyfile` và `nginx.conf` sang dự án cũ.
- **Lỗi có từ trước, chưa sửa (ngoài phạm vi):** Spring + Nuxt, `/api/docs` mở ra trang trắng. Proxy của Nitro tự đi theo redirect sang `/api/swagger-ui/index.html`, nên trình duyệt tải asset sai đường dẫn. Đã kiểm lại khi bỏ plugin header: vẫn lỗi. HD-03 vì vậy chưa đạt ở tổ hợp này.
- Trên AWS phải `terraform apply` sau `update` để `/api` có header. Chưa chạy trên AWS thật; `terraform validate` chạy trên CI.
- Review độc lập (6 phát hiện): sửa header cho `/api` trên AWS, lý do sai về `proxy.ts`, e2e cho HSTS khi HTTPS và `/api/docs`, cảnh báo HSTS trong runbook. Còn giới hạn của job `upgrade` (có từ trước).
