# Plan: Giai đoạn 6h — Nền tảng backend: log, lỗi, phân trang, cấu hình

- **Trạng thái:** Đã duyệt 2026-12-15 theo đề xuất, chưa triển khai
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
