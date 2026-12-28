# Plan: pack realtime bằng SSE

- **Trạng thái:** Đã duyệt ngày 2026-12-28, đang triển khai (câu hỏi mở chọn theo phương án đề xuất)
- **Ngày tạo:** 2026-12-28
- **Nguồn:** mục 3 của [`remaining-work.md`](remaining-work.md); mục 3.6 của plan 6g (`git show cbfa26e:docs/plan-phase-6g-web-ui.md`)
- **Cỡ task:** L, 3 PR, mỗi PR có review độc lập

## 1. Mục tiêu

Dự án chọn `backend.api: [rest, realtime]` có danh sách tự cập nhật khi tab khác hoặc người khác thêm mục, chạy được với nhiều bản API.

**Ngoài phạm vi:** WebSocket, chat, soạn thảo chung, thông báo đẩy khi app đã đóng, `add realtime` (xét sau PR 3).

## 2. Hiện trạng

- `realtime` đã chọn được nhưng `scaffold` chỉ báo "không được sinh".
- Web gọi API cùng nguồn gốc bằng cookie, nên `EventSource` của trình duyệt dùng được luôn. Mobile dùng Bearer token và không có `EventSource`.
- Access token sống 15 phút.
- Hàm `api()` có giới hạn 15 giây, không dùng cho luồng dài được.
- Đường đi qua proxy: Next.js `rewrites`, Nuxt `routeRules`, Vite khi dev; Caddy hoặc ALB khi chạy thật.

## 3. Thiết kế

### 3.1 Sự kiện chỉ là tín hiệu

Server gửi "danh sách `items` đã đổi", client **tải lại qua REST**. Không gửi dữ liệu trong sự kiện.

- Lỡ sự kiện không mất dữ liệu: nối lại thì tải lại một lần. Không cần bảng lưu sự kiện hay `Last-Event-ID`.
- Quyền đọc vẫn chỉ kiểm ở REST.
- Đổi lại, mỗi sự kiện tốn thêm một request. Client gộp sự kiện trong 500 ms.

### 3.2 Phát tới nhiều bản API: PostgreSQL `LISTEN/NOTIFY`

| Phương án | Nhận xét | Chọn |
|---|---|---|
| Trong RAM của mỗi bản API | Sai khi có từ 2 bản | Không |
| **`LISTEN/NOTIFY`** | Không thêm dịch vụ; gửi trong cùng transaction nên chỉ phát khi đã commit | **Có** |
| Redis | Thêm dịch vụ phải vận hành | Khi tải lớn |

Mỗi bản API giữ **một** kết nối `LISTEN` riêng, tự nối lại khi đứt; nối lại xong thì báo mọi client tải lại. Nội dung `NOTIFY` chỉ có tên chủ đề (giới hạn của PostgreSQL là 8000 byte).

### 3.3 `GET /api/events`

- Cần đăng nhập nếu dự án có auth. Hết hạn token thì server đóng luồng; client gia hạn phiên rồi nối lại.
- Gửi dòng giữ kết nối mỗi 25 giây, vì ALB mặc định cắt sau 60 giây im lặng.
- `Cache-Control: no-cache, no-transform`.
- Tối đa 5 luồng mỗi tài khoản. Không có auth thì giới hạn tổng số luồng.
- Khi tắt server, đóng luồng ngay để deploy không phải chờ.
- Client chậm bị ngắt, không giữ hàng đợi vô hạn.

### 3.4 Client

- **Web:** một `EventSource` cho cả app, gắn vào TanStack Query để tải lại đúng danh sách. Đọc phiên hết hạn qua một request thường, vì `EventSource` không cho biết mã 401.
- **Mobile:** `fetch` của `expo/fetch` (đọc được luồng) với Bearer token. Đóng khi app xuống nền, mở lại và tải lại khi quay về.
- Mất kết nối thì nối lại với thời gian chờ tăng dần có ngẫu nhiên, app vẫn dùng bình thường.

## 4. Các phần

| Phần | Nội dung |
|---|---|
| P0 | Thử luồng qua từng proxy: Next.js, Nuxt, Vite, Caddy có `encode`, và `expo/fetch` trên máy thật. **Proxy nào gom dữ liệu lại thì phải có cách khắc phục trước khi làm tiếp** |
| PR 1 | NestJS, React + Vite và Next.js, điểm nối, test hợp đồng |
| PR 2 | FastAPI, Spring, Gin; Vue, Nuxt |
| PR 3 | Expo, kiểm qua Caddy trong `deploy-e2e`, `idle_timeout` của ALB, skill, README |

## 5. Case

| ID | Case | Lớp |
|---|---|---|
| RT-10 | Hai trình duyệt: một bên thêm mục, bên kia thấy trong 2 giây | E2E |
| RT-11 | Hai bản API: ghi ở bản A, client của bản B nhận được | Integration |
| RT-12 | Transaction bị huỷ: không phát | Integration |
| RT-13 | Chưa đăng nhập: 401. Token hết hạn: luồng đóng, client nối lại | E2E |
| RT-14 | Đăng xuất: luồng đóng, không tự nối lại | E2E |
| RT-15 | Database khởi động lại: API tự nối lại, client tải lại | Integration |
| RT-16 | Mất mạng rồi có lại: thấy mục được thêm trong lúc mất mạng | E2E |
| RT-17 | Tắt server khi còn 50 luồng: thoát trong thời gian cho phép | Integration |
| RT-18 | Quá số luồng: từ chối. Đóng tab: tài nguyên được giải phóng | Integration |
| RT-19 | Qua Caddy có nén: sự kiện tới ngay, không bị gom | `deploy-e2e` |
| RT-20 | Im lặng 90 giây: luồng vẫn sống | Integration |
| RT-21 | Mobile: xuống nền rồi quay lại thì danh sách mới | Unit, máy thật |
| RT-22 | Không chọn `realtime`: snapshot không đổi | Snapshot |

## 6. Rủi ro

- **HTTP/1.1 chỉ cho khoảng 6 kết nối mỗi tên miền:** nhiều tab trên server chưa có HTTPS sẽ nghẽn. Có HTTPS thì Caddy dùng HTTP/2 nên không gặp; ghi trong README.
- **Spring giữ một luồng xử lý cho mỗi kết nối** nếu không cấu hình đúng: đo ở PR 2 với 200 kết nối.
- **PgBouncer chế độ transaction** không chạy được `LISTEN`: ghi trong tài liệu.
- **Chưa kiểm được:** ALB thật cần tài khoản AWS.

## 7. Cần bạn quyết

1. Có sản phẩm nào cần cập nhật tức thì không? Đề xuất: **chưa có thì hoãn**. Tải lại theo chu kỳ (`refetchInterval`) đủ cho phần lớn app và không cần pack.
2. Đồng ý dùng PostgreSQL thay vì Redis? Đề xuất: **có**.

## 8. Kết quả

### P0 và PR 1: NestJS và web React (2026-12-28)

**Đã làm:** pack `realtime-nestjs`, `realtime-auth-nestjs`, `realtime-web` (`follow`, e2e), `realtime-web-react`; 4 dòng ma trận (`nest-next-realtime`, `nest-react-realtime`, `nest-next-realtime-noauth`, `nest-next-realtime-add-auth`).

**Khác thiết kế:** `NOTIFY` do **trigger của database** phát (migration `20260104000000_realtime`), không sửa service. Vẫn chỉ phát khi đã commit, bắt cả thay đổi không đi qua API, và PR 2 dùng lại cho 4 backend. Muốn thêm danh sách khác thì thêm trigger cho bảng đó.

**P0:** luồng đi qua proxy dev của Next.js và Vite, sự kiện tới ngay. Chưa thử Nuxt, Caddy, ALB, `expo/fetch`.

**Test:** CLI đạt 100%. `nest-next-pg`: lint, typecheck, unit (91 API), 18 e2e (hai bản API trên một database), build, trình duyệt 24 pass 3 bỏ qua (3 lần). `nest-react-pg` không đăng nhập: lint, typecheck, unit (64 API, dòng 98,4%), e2e, build, trình duyệt 18 pass 3 bỏ qua.

**Chú ý vận hành:** `LISTEN` không chạy qua PgBouncer chế độ transaction. Mỗi bản API giữ thêm một kết nối database. HTTP/1.1 (chưa có domain) giới hạn khoảng 6 kết nối mỗi trình duyệt, mỗi tab chiếm một.

**Lỗi đã sửa sau review độc lập:** kết nối `LISTEN` chết ngầm không được phát hiện (thêm `SELECT 1` mỗi 25 giây); các lần tải lại huỷ lẫn nhau; luồng mở trong lúc đang tắt server làm treo deploy; RT-10 có thể đạt mà không cần sự kiện. Đã kiểm thêm `add auth` trên dự án realtime: e2e và trình duyệt 24 pass (3 lần).

**Chưa kiểm:** đóng luồng khi token hết hạn chỉ có unit test; RT-17 với 1 luồng thay vì 50.

### PR 2a: Vue và Nuxt (2026-12-28)

**Đã làm:** pack `realtime-web-vue` (dùng chung `follow`), 2 dòng ma trận `nest-vue-realtime`, `nest-nuxt-realtime`.

**Test:** CLI đạt 100%. Project sinh ra với NestJS: lint, typecheck, unit, e2e, build đạt; trình duyệt Nuxt 24 pass, Vue 23 pass (mỗi cái 3 bỏ qua). **P0:** proxy dev của Nuxt truyền luồng được.

### PR 2b: FastAPI (2026-12-28)

**Đã làm:** pack `realtime-fastapi` (`hub.py`, `routes.py`), `realtime-auth-fastapi`; 2 dòng ma trận CI. Trigger nằm trong migration `0001`, không phải migration riêng: chuỗi revision Alembic nhờ vậy vẫn nhận được `add auth` về sau, và realtime chỉ chọn được lúc `scaffold`.

**Test:** CLI đạt 100%. Project sinh ra (có đăng nhập, không đăng nhập, thêm đăng nhập sau): ruff, mypy, pytest unit (coverage 98–99%), e2e với hai tiến trình `serve.py` thật, trình duyệt.

**Sửa sau review độc lập:** `LISTEN` không có giới hạn thời gian; SIGTERM đến trước luồng đầu tiên làm treo tắt server (nay gắn lúc khởi động, thêm `timeout_graceful_shutdown=8`); test RT-15 chưa kiểm trường hợp kết nối im lặng; log của listener mang `requestId` của người khác.

**Chưa kiểm:** Caddy/ALB; mất mạng thật; token hết hạn trên luồng đang mở mới có unit test; RT-17 với 1 luồng.

### PR 2c: Gin (2026-12-28)

**Đã làm:** pack `realtime-gin` (`internal/events`), `realtime-auth-gin`; seam `internal/app/events.go`; `app.go` đóng các luồng khi bắt đầu tắt server; trigger trong migration goose `00001`; 2 dòng ma trận CI.

**Test:** CLI đạt 100%. Project sinh ra (có đăng nhập, không đăng nhập, thêm đăng nhập sau): gofmt, staticcheck, vet, unit (coverage 87–89%), e2e với hai bản API trên PostgreSQL thật, trình duyệt.

**Sửa sau review độc lập:** thêm test cho việc đóng luồng khi token hết hạn và giải phóng chỗ khi client ngắt; nới hạn ghi trong test để khỏi chập chờn; bỏ kiểm tra lỗi `Flush` vốn không bao giờ xảy ra.

**Chưa kiểm:** Caddy/ALB; mất mạng thật; RT-17 với ít luồng hơn 50.

### PR 2d: Spring Boot (2026-12-29)

**Đã làm:** pack `realtime-spring` (`events/`), `realtime-auth-spring`; trigger trong `V1__init.sql`; driver `postgresql` chuyển sang scope compile khi có realtime; `SecurityConfig` cho phép dispatch `ASYNC`; 2 dòng ma trận CI.

**Test:** CLI đạt 100%. Project sinh ra (có đăng nhập, không đăng nhập, thêm đăng nhập sau): spotless, unit kèm ngưỡng coverage 80%, IT với hai bản API trên PostgreSQL thật, build, trình duyệt. Chạy tay file jar: client ngắt giữa chừng không sinh lỗi, tắt server khi còn luồng mở mất 0,5 giây.

**Chưa kiểm:** Caddy/ALB; mất mạng thật; RT-17 với ít luồng hơn 50.

**Sửa sau review độc lập:** `HEAD /api/events` giữ chỗ mãi (Spring, và cả NestJS); heartbeat Spring rút còn 10 giây vì server chỉ biết client đã ngắt khi ghi lỗi (tab đóng vẫn giữ chỗ tối đa khoảng 20 giây); hai test có race; RT-15 tìm kết nối theo `application_name`.

### PR 3: Expo, Caddy, tài liệu (2026-12-29)

**Đã làm:** pack `realtime-expo` (`follow.ts` đọc luồng bằng `expo/fetch`, đóng khi app xuống nền); `authFetch` nhận thêm tham số `send`; `deploy-e2e` kiểm RT-19 qua Caddy cho 4 backend; mục "Live updates" trong README; một dòng trong skill `scaffold`.

**ALB:** không đổi `idle_timeout` (mặc định 60 giây), vì server gửi dòng giữ kết nối mỗi 10–25 giây.

**Test:** CLI đạt 100%; project Expo sinh ra đạt lint, typecheck, test (coverage dòng 100% cho phần realtime). RT-19 chỉ chạy trên CI.

**Chưa kiểm:** `expo/fetch` trên máy thật hoặc giả lập (P0 của plan còn mở cho mobile); ALB thật.

**Sửa sau review độc lập:** RT-19 sẽ fail trên NestJS (API này lắng nghe từ lúc khởi động nên không gửi `*`); app không đọc lại danh sách khi luồng bị từ chối; thiếu test cho `send` sau khi gia hạn phiên; bỏ phụ thuộc `TextDecoder` (dòng sự kiện chỉ có ASCII).
