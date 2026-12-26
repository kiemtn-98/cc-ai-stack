# Plan: Giai đoạn 6g — UI, form và skill giao diện cho web

- **Trạng thái:** P0, P1 đã triển khai (PR #110); P2 đã triển khai và review 2026-12-26 (PR #111); P3 đã triển khai và review 2026-12-26 (PR #112); phát hành chưa làm
- **Ngày tạo:** 2026-12-15
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (giai đoạn 6)
- **Liên quan:** [`plan-phase-6-auth.md`](plan-phase-6-auth.md) (màn đăng nhập sẽ dùng lại phần này), [`plan-pilot-a7.md`](plan-pilot-a7.md)
- **Cỡ task:** **L**, chia 3 phần, mỗi phần một PR và có review độc lập

## 1. Mục tiêu

Dự án web sinh ra có giao diện gọn, thông dụng và dùng được ngay; form có validate theo schema; agent có quy tắc để các màn làm sau giữ cùng một kiểu.

**Xong khi:**

1. Cả bốn stack web (Next.js, React + Vite, Vue + Vite, Nuxt) sinh ra có Tailwind, khung trang, sáng/tối, đủ trạng thái đang tải, rỗng, lỗi.
2. Stack React có component shadcn/ui trong code của dự án và `components.json` để thêm component về sau.
3. Form "items" validate bằng zod, báo lỗi cạnh ô nhập, đọc được bằng screen reader.
4. Có sẵn icon, toast và một hàm gọi API dùng chung, có xử lý lỗi.
5. Plugin `cc` có skill `ui`, được gọi khi task đụng tới màn hình.
6. Một màn bị lỗi thì hiện thông báo và nút thử lại, không trắng trang; Next.js và Nuxt có trang 404.
7. Chọn thêm "Realtime" lúc `init` không còn làm `scaffold` dừng.
8. Lựa chọn nào gắn T1 trong catalog thì `scaffold` sinh được thật.

**Ngoài phạm vi:** MUI, Ant Design, Chakra; sinh TanStack Router và Zustand; shadcn-vue; giao diện mobile Expo (6i); tự nâng cấp UI cho dự án đã sinh; sinh kiểu TypeScript từ OpenAPI (xem 3.5); pack realtime (xem 3.6).

## 2. Hiện trạng (khảo sát 2026-12-15)

| Chỗ | Hiện trạng |
|---|---|
| `planScaffold` | `frontend.ui` chỉ được sinh khi là Tailwind + Next.js; mọi trường hợp khác vào danh sách "khai báo nhưng không sinh" |
| Preset | Cả 9 preset khai báo `ui: [tailwind]`, nên 3 stack còn lại khai báo mà không có |
| Catalog | `shadcn` và `zustand` gắn T1 nhưng không có pack |
| Màn "items" | Hai bản: `web-common` (React), `web-common-vue`. Một ô nhập, chống gửi đúp bằng cờ đồng bộ |
| Hợp đồng e2e | `smoke.spec.ts` dùng chung cho 4 stack: nhãn `New item`, nút `Add`, không tràn ngang ở 320 px, bấm đúp chỉ thêm một lần |
| Gọi API | `src/items/api.ts` (giống nhau ở React và Vue) có hàm `call()` riêng; lỗi chỉ là `Request failed (<mã>)`, bỏ nội dung server trả về |
| Trang lỗi | Không stack nào có sẵn trang 404 hay trang lỗi; chỉ pack `sentry-nextjs` có `global-error.tsx`. React và Vue + Vite chưa có router |
| Realtime | `init` đã có lựa chọn "Realtime (WebSocket/SSE)" ở câu "Kiểu API". Chọn kèm REST thì `scaffold` báo `backend.api = rest, realtime (tested: rest)` và dừng với mã 1, không sinh cả phần REST (đã chạy thử trên `0.14.1`) |
| Pack Sentry | Không ghi đè file giao diện nào của màn chính; trang lỗi mới phải báo được cho Sentry (xem 3.7) |
| `update` | File trong `apps/web/src` là `seed`, không bị `update` đụng tới |

**Đã thử trong thư mục tạm** (`create-vite` 9.4.0, Vite 8, Tailwind 4.3.5, `shadcn` 4.24.1):

- `shadcn init` và `add` chạy được không cần tương tác, `build` đạt.
- `lint` **lỗi** ở `button.tsx` (`react-refresh/only-export-components`).
- Lệnh tự thêm `shadcn`, `cn`, `@fontsource-variable/geist`, `tw-animate-css` vào `dependencies` với phiên bản `^`, trái cách ghim cứng của repo.

**Tương thích đã kiểm bằng `npm view`:**

| Gói | Kết quả |
|---|---|
| `@hookform/resolvers` 7.0.20 | Nhận zod 3.25+ và 4 |
| `@vee-validate/zod` 4.15.1 | Chỉ nhận zod 3.24+, **không nhận zod 4** |
| `nestjs-zod` 5.6.0 | Chỉ nhận NestJS 10, 11; repo sinh bằng CLI NestJS 12 |
| `@tailwindcss/vite` 4.3.5 | Nhận Vite 5.2 đến 8 |
| `lucide-react`, `@lucide/vue` 1.92.0 | Nhận React 19, Vue 3. `lucide-vue-next` đã deprecated, không dùng |
| `sonner` 2.0.8 | Nhận React 18, 19 |
| `vue-sonner` 2.1.0 | Khai báo peer là các gói Nuxt 4; phải thử trên Vue + Vite không có Nuxt |
| `openapi-typescript` 7.13.0 | Chỉ nhận TypeScript 5; dự án sinh ra dùng TypeScript 6 |

## 3. Quyết định thiết kế

### 3.1 UI

| Phương án | Ưu | Nhược | Chọn |
|---|---|---|---|
| A. Chạy `shadcn` CLI lúc scaffold | Luôn mới | Nội dung lấy từ registry lúc chạy nên không tái lập được; phiên bản `^`; phải sửa lỗi lint sau khi sinh | Không |
| **B. Chép sẵn component vào pack**, kèm `components.json` | Tái lập được, ghim phiên bản, test được; người dùng vẫn chạy `shadcn add` để thêm | Phải tự cập nhật bản chép | **Có** |
| C. Dùng MUI hoặc Ant Design làm mặc định | Nhiều component sẵn | Nặng, khó đổi kiểu, chỉ cho React | Không |

- Tailwind là nền cho cả bốn stack, như Next.js hiện nay. Vite và Vue dùng `@tailwindcss/vite`; Nuxt thêm cùng plugin qua `vite.plugins`.
- Chỉ chép component màn mẫu dùng tới: button, input, label, field, card, table, alert, skeleton, spinner, toaster. Không chép dư.
- Dùng font hệ thống, không thêm gói font. Bỏ gói nào mà bản chép không cần.
- Sáng/tối theo `prefers-color-scheme` qua biến CSS; chưa có nút chuyển.
- Giữ ghi chú nguồn và giấy phép của shadcn/ui trong pack (kiểm giấy phép khi làm).
- `shadcn` chỉ hiện khi frontend là Next.js hoặc React + Vite. Preset React đổi thành `[tailwind, shadcn]`, preset Vue giữ `[tailwind]`.
- `zustand` hạ xuống T2 cho đúng thực tế.

### 3.2 Tránh nhân tổ hợp

UI và form là hai lựa chọn độc lập. Nếu mỗi pack ghi đè cả màn "items" thì phải bảo trì mọi tổ hợp. Vì vậy tách màn thành `item-form` và `item-list`, cùng import `@/components/ui/*`:

- Pack gốc cung cấp component đơn giản bằng Tailwind.
- Pack `ui-shadcn` thay các file component đó, giữ nguyên tên và props mà màn mẫu dùng.
- Pack form chỉ thay `item-form`.

Cần thêm alias `@/` cho React + Vite (Vite, tsconfig, Vitest).

### 3.3 Form

Trường mới `frontend.forms`, mặc định `none` khi thiếu để manifest cũ vẫn hợp lệ.

| Stack | Đề xuất | Lý do |
|---|---|---|
| Next.js, React + Vite | `react-hook-form` + `zod` 4 + `@hookform/resolvers` | Phổ biến, tương thích |
| Vue, Nuxt | `@tanstack/vue-form` + `zod` 4 | `@vee-validate/zod` kẹt ở zod 3. Chốt sau bước thử ở P0; phương án lùi là composable nhỏ gọi `schema.safeParse` |

- Schema của màn mẫu khớp `CreateItemDto`: cắt khoảng trắng, bắt buộc, tối đa 200 ký tự, không chứa ký tự NUL.
- **Server vẫn là nơi quyết định.** Không dùng chung schema với backend: ba trong bốn backend không phải TypeScript, và `nestjs-zod` chưa nhận NestJS 12. Có test giữ giới hạn ở client khớp với API.
- Giữ cờ chống gửi đúp hiện có, vì trạng thái "đang gửi" của thư viện chỉ cập nhật ở lần render sau.
- Gắn lỗi theo từng trường do server trả về: chưa làm, vì chưa khảo sát định dạng lỗi của bốn backend.

### 3.4 Skill `ui`

| Nguồn | Nhận xét | Dùng thế nào |
|---|---|---|
| **Skill `cc:ui` tự viết** | Bám đúng component và token của dự án | Mặc định |
| [Skill](https://ui.shadcn.com/docs/skills) và [MCP](https://ui.shadcn.com/docs/mcp) chính thức của shadcn | Giúp agent tra đúng component | Gợi ý cài, không tự cài |
| `frontend-design` của Anthropic (marketplace `claude-plugins-official`) | Yêu cầu thiết kế khác biệt, "take aesthetic risk", tránh kiểu mặc định: **ngược** với mục tiêu thông dụng | Chỉ gợi ý cho landing page |

Plugin Claude Code khai báo được phụ thuộc, nhưng phụ thuộc khác marketplace cần allowlist và có thể làm `cc` không nạp được. Vì vậy không thêm phụ thuộc, chỉ ghi lệnh cài trong skill và README.

Nội dung `cc:ui`:

1. Đọc `components.json`, token CSS và các màn đang có trước khi viết.
2. Dùng lại component; thiếu thì thêm bằng `shadcn add` (React) và kiểm diff.
3. Mẫu cho màn hay gặp: danh sách có lọc và phân trang, form tạo/sửa, chi tiết, xác nhận xoá.
4. Mỗi màn đủ trạng thái tải, rỗng, lỗi, không có quyền.
5. Sàn chất lượng: nhãn cho ô nhập, thấy được focus, đi được bằng bàn phím, đủ tương phản, dùng được ở 320 px.
6. Toast chỉ cho kết quả thao tác; icon lấy từ lucide; gọi API qua `src/lib/api.ts`.
7. Chụp màn ở hai cỡ và hai chế độ sáng/tối để tự kiểm, giới hạn số ảnh để tiết kiệm token.
8. Ghi quyết định về màu, mật độ, bố cục vào `docs/ui.md`.

`dev-implement` và `dev-workflow` trỏ tới `ui` khi task có màn hình. Agent khác nhận cùng quy tắc qua `agent-rules`.

### 3.5 Icon, toast, loading và gọi API

Chỉ cài sẵn thứ gần như màn nào cũng dùng, vì mỗi gói phải ghim phiên bản, test và nâng cấp trên cả bốn stack.

| Nhu cầu | Quyết định |
|---|---|
| Icon | `lucide-react` (React), `@lucide/vue` (Vue, Nuxt). Cùng bộ icon mà `shadcn init` chọn |
| Toast | `sonner` (React), `vue-sonner` (Vue, Nuxt; chốt sau P0). Chỉ báo kết quả của một thao tác; lỗi nhập liệu luôn nằm cạnh ô nhập |
| Loading | Không thêm gói: skeleton, spinner từ icon lucide, trạng thái "đang gửi" trên nút. TanStack Query cho biết lúc nào đang tải |
| Gọi API | Không thêm axios hay ky: TanStack Query đã lo cache, tải lại và thử lại. Tách `call()` ra `src/lib/api.ts` |

`src/lib/api.ts` gồm:

- `ApiError` có mã trạng thái và thông báo từ server. Nội dung lỗi lạ (HTML của proxy, rỗng) thì dùng thông báo chung, không hiện nguyên văn.
- Phản hồi không có nội dung (204) và timeout.
- Một chỗ duy nhất để auth (6a) xử lý lỗi 401 về sau.

Để sau, skill `ui` ghi sẵn gói nên chọn để agent không mỗi lần chọn một kiểu: `@tanstack/react-table` cho bảng nâng cao, `date-fns` cho ngày giờ. Sinh kiểu từ OpenAPI cần plan riêng, vì công cụ chưa nhận TypeScript 6.

### 3.6 Realtime

Không cài sẵn thư viện và không thêm câu hỏi: phần lớn app không cần, và câu "Kiểu API" đã có lựa chọn này.

- **Sửa lỗi:** `planScaffold` yêu cầu `backend.api` có `rest`; `realtime` đi kèm thì vào danh sách "khai báo nhưng không sinh". `graphql`, `trpc`, `grpc`, hoặc chỉ có `realtime` mà không có `rest`, vẫn báo chưa hỗ trợ như hiện nay.
- **Skill `architecture`:** thêm bảng chọn cách làm, chốt bằng ADR theo yêu cầu trong PRD. Chọn cách đơn giản nhất đáp ứng được.

| Nhu cầu | Cách làm |
|---|---|
| Số liệu cập nhật, chậm vài giây được | TanStack Query tải lại theo chu kỳ (`refetchInterval`), chỉ cần REST |
| Server báo một chiều: thông báo, tiến độ | SSE |
| Hai chiều, liên tục: chat, cùng soạn thảo | WebSocket |

ADR cho SSE hoặc WebSocket phải trả lời: xác thực kết nối, kết nối lại và dữ liệu bị lỡ, chạy nhiều bản API thì đồng bộ bằng gì, proxy có chuyển tiếp được không.

### 3.7 Khung trang và trang lỗi

**Khung trang:** header có tên dự án, vùng nội dung giới hạn chiều rộng, dùng tốt từ 320 px. Không làm sẵn sidebar hay menu, vì dự án mới chỉ có một màn.

| Stack | Trang lỗi | Trang 404 |
|---|---|---|
| Next.js | `error.tsx` và `global-error.tsx` | `not-found.tsx` |
| Nuxt | `error.vue` | Dùng chung `error.vue`, trả đúng mã 404 |
| React + Vite | Error boundary quanh app | Chưa có, vì chưa có router. Skill `ui` nhắc thêm khi dự án cài router |
| Vue + Vite | `onErrorCaptured` quanh app | Như trên |

- Trang lỗi có nút thử lại và không hiện nội dung lỗi gốc.
- Lỗi đã bị trang lỗi bắt vẫn phải tới Sentry, đúng một lần. `error.tsx` chặn lỗi trước `global-error.tsx`, nên phải tự báo.
- `global-error.tsx` hiện do `sentry-nextjs` tạo; pack gốc thêm bản không có Sentry, pack Sentry ghi đè như hiện nay.

## 4. Các phần

| Phần | Nội dung | Đầu ra |
|---|---|---|
| **P0 Thử** | `@tanstack/vue-form` + zod 4 trên Vue và Nuxt (SSR); Tailwind trên Nuxt; `vue-sonner` trên Vue + Vite và Nuxt; `components.json` chép sẵn vẫn chạy được `shadcn add` | Chốt 3.1, 3.3, 3.5, cập nhật plan |
| **P1 UI** | Tailwind cho 3 stack, tách màn mẫu, khung trang, trang lỗi và 404, pack `ui-shadcn`, icon, toast, `src/lib/api.ts`, sửa catalog và preset, sửa lỗi `realtime` làm dừng scaffold, kiểm a11y trong e2e | PR 1 |
| **P2 Form** | Trường `frontend.forms`, pack `forms-react` và `forms-vue`, `detect`, i18n, preset | PR 2 |
| **P3 Skill** | `cc:ui`, nối vào `dev-implement`, `dev-workflow`, `agent-rules`, bảng realtime trong `architecture`, eval, README hai bản | PR 3 |
| **Phát hành** | CHANGELOG, `release-check`, RC lên `next` rồi bản chính | Cần bạn duyệt |

**Thời gian nếu tôi làm:** khoảng 3–4 giờ. Phần viết chỉ chừng nửa giờ (khoảng 200 nghìn token); còn lại là cài gói, scaffold thử bốn stack, chạy eval và chờ `scaffold-e2e`. Chưa gồm thời gian bạn duyệt từng PR. Sai số lớn nhất nằm ở số vòng CI phải chạy lại.

## 5. Ảnh hưởng

| Vùng | File |
|---|---|
| CLI | `catalog.ts`, `ids.ts`, `schema.ts`, `plan.ts`, `stacks.ts`, `detect/rules.ts`, i18n, 9 preset |
| Pack | `ts-react-vite`, `ts-nextjs`, `ts-vue-vite`, `ts-nuxt`, `web-common`, `web-common-vue`, `web-e2e`, `sentry-*` của web; mới: `ui-shadcn`, `forms-react`, `forms-vue` |
| Plugin | Skill mới `ui`; `dev-implement`, `dev-workflow`, `scaffold`, `architecture` |
| Test | Snapshot của mọi preset, `scaffold-e2e` |

**Dự án đã sinh:** `update` không đổi giao diện. Muốn dùng thì theo hướng dẫn trong skill `ui`. `add` cho UI và form để sau, vì các file này người dùng thường đã sửa.

| Rủi ro | Cách xử lý |
|---|---|
| CLI cũ không đọc được manifest có `frontend.forms` (schema chặt) | Ghi ở CHANGELOG; hướng dẫn dùng `@latest` |
| Bản chép shadcn lỗi thời | Ghi phiên bản nguồn; kiểm mỗi lần nâng `versions.json` |
| Coverage của dự án sinh ra giảm | `coverage.include` gồm `src/items` và `src/lib/api.ts`; component chép không tính, nhưng phải qua lint và typecheck |
| Nuxt SSR lệch khi hydrate form | Giữ cờ `ready` và test SSR hiện có |
| `ui` tranh lượt với `dev-workflow` | Eval cho cả trường hợp không được gọi |

## 6. Ma trận test

| ID | Case | Ưu tiên | Mức |
|---|---|---|---|
| UI-01 | 4 stack: có Tailwind, danh sách "không sinh" hết `tailwind` | P0 | Unit |
| UI-02 | React + `shadcn`: có component và `components.json`; React không `shadcn`: vẫn build được | P0 | Unit, e2e CI |
| UI-03 | Vue hoặc Nuxt không chọn được `shadcn`; manifest viết tay vẫn báo rõ là không sinh | P0 | Unit |
| UI-04 | `smoke.spec.ts` hiện có đạt, không sửa assertion | P0 | e2e, 4 stack |
| UI-05 | Không lỗi axe mức serious, critical ở sáng và tối | P1 | e2e |
| UI-06 | Đủ trạng thái tải, rỗng, lỗi | P1 | Unit trong dự án sinh |
| UI-07 | Mọi lựa chọn T1 của `frontend.*` đều được sinh | P0 | Unit, chống tái diễn |
| UI-08 | `shadcn add` chạy được trên dự án sinh ra | P1 | CI hằng đêm |
| UI-09 | `api.ts`: lỗi có thông báo từ server, nội dung lỗi không phải JSON, 204, timeout, mất mạng | P0 | Unit trong dự án sinh |
| UI-10 | Thêm item thành công: hiện toast, screen reader đọc được (vùng `aria-live`) | P1 | Unit, e2e |
| UI-11 | Tên item xuất hiện đúng một lần trên trang: toast không lặp lại tên, để `smoke.spec.ts` vẫn đạt | P0 | e2e |
| UI-12 | Icon trang trí ẩn với screen reader; nút chỉ có icon phải có nhãn | P1 | e2e (axe), eval |
| UI-13 | Màn bị lỗi lúc render: hiện trang lỗi, bấm thử lại thì chạy tiếp, không lộ nội dung lỗi gốc | P0 | Unit, 4 stack |
| UI-14 | Next.js và Nuxt: đường dẫn lạ trả mã 404 và trang 404 có link về trang chủ | P0 | e2e |
| UI-15 | Có Sentry: lỗi bị trang lỗi bắt được báo đúng một lần | P1 | Unit |
| RT-01 | `[rest, realtime]`: scaffold đạt, `realtime` nằm trong danh sách "không sinh" | P0 | Unit |
| RT-02 | Chỉ `[realtime]`, hoặc có `graphql`, `trpc`, `grpc`: vẫn báo chưa hỗ trợ | P0 | Unit |
| RT-03 | Chỉ `[rest]`: không đổi gì so với hiện nay | P0 | Snapshot |
| RT-04 | PRD cần cập nhật chậm vài giây: `architecture` đề xuất tải lại theo chu kỳ, không đề xuất WebSocket | P1 | Eval |
| FM-01 | Để trống, chỉ khoảng trắng: hiện lỗi, không gọi API | P0 | Unit trong dự án sinh |
| FM-02 | 200 ký tự được, 201 bị chặn, ký tự NUL bị chặn | P0 | Unit |
| FM-03 | Lỗi nối với ô nhập (`aria-invalid`, `aria-describedby`), focus về ô lỗi | P1 | Unit |
| FM-04 | Gửi đúp chỉ tạo một request | P0 | Unit, e2e |
| FM-05 | Server trả lỗi: giữ nội dung đã nhập, hiện thông báo | P0 | Unit |
| FM-06 | Manifest cũ không có `forms` vẫn đọc được | P0 | Unit |
| FM-07 | Giới hạn ở client khớp với API | P1 | e2e |
| FM-08 | 4 tổ hợp React (có/không `shadcn` × có/không form) lint, typecheck, build đạt | P0 | CI |
| SK-01 | "làm màn danh sách đơn hàng" gọi `ui` và dùng component có sẵn | P0 | Eval |
| SK-02 | Task chỉ có backend không gọi `ui` | P0 | Eval |
| SK-03 | Yêu cầu tiếng Việt; không sửa code khi plan chưa duyệt | P1 | Eval |

Round 1: test ở trên và coverage `cli/` không giảm. Round 2 (Chrome) và Round 3 (Playwright) chạy trên dự án sinh từ `nest-react-pg` và `nest-nuxt-pg`.

## 7. Thứ tự với việc khác

1. **PR #98** xong trước, vì cùng đụng snapshot.
2. **Trước auth (6a):** màn đăng nhập, đăng ký dùng luôn component và form này, khỏi viết hai lần.
3. **Pilot A7:** không đổi gói web giữa chừng. Nếu pilot scaffold trước khi phần này phát hành thì ghi thiếu sót UI vào nhật ký và thêm UI qua task trong backlog.

## 8. Quyết định đã chốt (2026-12-15, theo đề xuất)

1. **Form:** bật sẵn trong mọi preset.
2. **shadcn/ui:** mặc định cho preset React; preset Vue chỉ có Tailwind.
3. **Phiên bản:** phần này phát hành là `0.15.0`, tiếp theo là 6h (`0.16.0`), 6k (`0.17.0`) rồi auth 6a (`0.18.0`).
4. **Pilot A7:** chạy tiếp với bản hiện có, không chờ phần này.
5. **Thư viện đi kèm:** thêm icon và toast; loading và gọi API không thêm gói (mục 3.5).
6. **Realtime:** sửa lỗi làm dừng scaffold và thêm bảng chọn cách làm; pack realtime để sau auth (mục 3.6).
7. **Trang lỗi và khung trang:** thêm cho cả bốn stack, trang 404 chỉ cho Next.js và Nuxt (mục 3.7).

## 9. Kết quả P0 và P1 (2026-12-26)

### P0: thử

| Mục | Kết quả |
|---|---|
| `components.json` viết tay + `shadcn add` 4.24.1 | Chạy được. Component import `cn` từ gói `cn` (chính thức của shadcn, ghim `0.5.2`); `next-themes` chỉ toaster dùng nên bỏ |
| `vue-sonner` 2.1.0 trên Vue + Vite và Nuxt | Chạy được, peer Nuxt là tuỳ chọn |
| Tailwind 4.3.5 trên Nuxt qua `vite.plugins` | Chạy được |
| `@tanstack/vue-form` 1.33.6 + zod 4.6.7 (cho P2) | Test SSR và validate đạt, typecheck và build đạt trên Vue và Nuxt. **Chốt 3.3:** dùng `@tanstack/vue-form`, không cần phương án lùi |

### P1: đã làm

- Tailwind và khung trang cho cả bốn stack; màn "items" tách `item-form`, `item-list`; component trong `components/ui`; theme sáng/tối trong `src/styles/theme.css`.
- Pack mới `ui-shadcn` (kèm giấy phép MIT của shadcn/ui); 7 preset React đổi thành `[tailwind, shadcn]`; wizard gợi ý `shadcn` khi chọn Next.js hoặc React + Vite.
- `src/lib/api.ts` (`ApiError`, timeout 15 giây, 204), toast, icon.
- Trang lỗi cho bốn stack, 404 cho Next.js và Nuxt; lỗi bị chặn báo qua `src/report-error.ts`, pack Sentry ghi đè.
- Sửa lỗi `[rest, realtime]` làm `scaffold` dừng; `zustand` xuống T2.
- CI: `shadcn add dialog` trong `scaffold-e2e` (không chạy ở pull request).

### Khác với thiết kế

- Nuxt **không dùng `NuxtErrorBoundary`** mà dùng chung `AppErrorBoundary` với Vue để unit test được; chỉ bắt lỗi phía client.
- Nuxt có thêm `app/pages/index.vue`: không có router thì đường dẫn lạ trả 200.
- `components/ui` bản shadcn có thêm `separator.tsx` (do `field.tsx` cần) và `src/styles/variants.css` chép từ `shadcn/tailwind.css`.
- `global-error.tsx` của pack Sentry được thêm nút thử lại.
- Test cũ đổi kỳ vọng theo thiết kế: danh sách "không sinh" (`scaffold`, `scaffold-vue` C-PL-04), danh sách pack (`fastapi`, `gin`, `spring`), so sánh preset Vue với React (`scaffold-vue-m3`), snapshot.

### Test

| Nhóm | Kết quả |
|---|---|
| CLI (`pnpm test`) | 1194/1194 (100%); coverage statements 96,96%, branches 92,56%, functions 98,47%, lines 98,39% |
| Script repo, `validate.py` | 25/25, OK |
| Project sinh ra: lint, typecheck, unit, build | Đạt trên React, Next.js, Vue, Nuxt; React và Next.js không `shadcn`; bốn bản có Sentry |
| Coverage project sinh, đo trước review (`src/items`, `src/lib/api.ts`) | React: 100% lines, 97% branches. Vue: 100% lines, 95% branches |
| e2e Playwright | React 5/5, Vue 5/5, Next.js 6/6, Nuxt 6/6; `smoke.spec.ts` không sửa |
| Round 2 (Chrome, React) | Thêm item, toast, HTML hiện dạng chữ; console không có lỗi của app |
| Round 3 (Playwright, React và Nuxt) | 320 px không tràn, server 500, mất mạng, bàn phím và focus, 404, boundary và thử lại (Nuxt) |

Case: UI-01..05, UI-07, UI-09..11, UI-14, RT-01..03 đạt. UI-06 đạt (unit: tải, rỗng, lỗi). UI-08 đạt khi chạy tay, bước CI chưa chạy lần nào. UI-12 chỉ kiểm bằng axe. UI-13 đạt (unit bốn stack). UI-15 đạt (unit). RT-04, SK, FM thuộc P2 và P3.

**Chưa test:** image Docker và compose, `scaffold-e2e` trên CI, preset FastAPI, Spring, Gin, Expo (phần web giống), gửi lỗi thật lên Sentry, Windows.

### Lưu ý vận hành

- Không có biến môi trường hay migration mới.
- `update` không đổi giao diện dự án cũ (đã kiểm: chỉ render file `tracked`). `add sentry` trên dự án cũ tạo thêm `src/report-error.ts`, chưa được dùng ở đâu.
- Component thêm sau bằng `shadcn add` (dialog, select...) dùng class của `tw-animate-css`, chưa cài: chạy được nhưng không có hiệu ứng. Skill `ui` (P3) nên nhắc.
- React + Vite và Vue + Vite trả 200 cho đường dẫn lạ vì chưa có router.
- CHANGELOG viết ở bước phát hành.

### Review độc lập (2026-12-26)

Subagent `cc:independent-reviewer` báo 9 điểm, tất cả được xử lý. Lỗi 1–5, 7, 8 có test tái hiện fail trước khi sửa.

| # | Lỗi | Sửa |
|---|---|---|
| 1 | Boundary Vue/Nuxt nuốt lỗi: không có Sentry thì console trống | `console.error` trong boundary |
| 2 | Boundary thay cả màn khi một event handler lỗi | Lỗi từ event handler được đi tiếp, giống React |
| 3 | Nuxt: lỗi `fatal` (404 khi điều hướng) bị chặn, không tới `error.vue` | Lỗi `fatal` được đi tiếp |
| 4 | Hồi quy: ô nhập chỉ xoá sau khi tải lại danh sách | Xoá ngay khi lưu xong |
| 5 | Next.js: "Try again" dùng `reset`, không tải lại dữ liệu server | Dùng `retry` (Next 16.5.1) |
| 6 | CI không sinh React thiếu `shadcn` | Thêm `nest-react-plain` vào `scaffold-e2e` |
| 7 | `global-error` của Sentry báo lại lỗi server | Bỏ qua lỗi có `digest` |
| 8 | `signal` của người gọi ghi đè timeout | `AbortSignal.any`; người gọi huỷ thì ném lại nguyên lỗi |
| 9 | Test UI-03 chỉ chép cấu hình | Gọi `choices()` và `defaultValue()` của wizard |

Sau khi sửa: sáu biến thể (React, React không `shadcn`, Next.js, Next.js + Sentry, Vue, Nuxt) pass lint, typecheck, unit, build; e2e React 5/5, Vue 5/5, Next.js 6/6, Nuxt 6/6. Không chạy lại biến thể Sentry của React, Vue, Nuxt sau các sửa này.

**Còn lại:** UI-12 chỉ kiểm bằng axe; UI-15 kiểm bằng hai nửa có mock, chưa có test nối boundary với Sentry thật.

### CI của PR #110 (2026-12-26): 3 job fail

| Job | Nguyên nhân | Sửa |
|---|---|---|
| `nest-react-plain` | `sed` viết cho `ui: [...]` một dòng, còn `init` ghi dạng block | Xoá dòng `- shadcn` và dừng nếu còn |
| `spring-vue-expo-sentry` | Lỗi của màn mẫu, có từ trước: thêm item khi lần tải danh sách đầu chưa xong thì TanStack Query dùng lại request cũ, item không hiện | `cancelQueries` trước `invalidateQueries`, có test tái hiện |
| `spring-vite-sentry` | Suy đoán: axe đo lúc nút đang từ mờ sang rõ | `ui.spec.ts` tắt transition và chờ nút bật lại |

**Đính chính:** các kết quả "React/Next.js không `shadcn`" ghi ở trên **sai**: lệnh `sed` khi thử local cũng không khớp nên project vẫn có `shadcn`. Đã kiểm lại với project thật sự không có `components.json`: lint, typecheck, unit, build đạt, e2e 5/5 (React) và 6/6 (Next.js).

**Còn lại:** app Expo (`ts-expo/.../items-screen.tsx`) dùng cùng kiểu `invalidateQueries` nên có thể có cùng race; chưa kiểm, ngoài phạm vi 6g.

### CI lần hai: `gin-next-pg` fail

Next.js render sẵn form ở server, nên bấm Add trước khi React hydrate chỉ submit form thường và mất dữ liệu (lỗi có từ trước; API nhận 4 `POST` cho 5 test thêm item). Đã tái hiện bằng cách làm chậm JavaScript. `item-form.tsx` giờ khoá ô nhập và nút cho tới khi sẵn sàng, như bản Vue, có test SSR.

**P2:** `item-form` của pack `forms-react` và `forms-vue` phải giữ cờ này.

## 10. Kết quả P2 (2026-12-26)

### Đã làm

- Trường `frontend.forms` (`react-hook-form`, `tanstack-form`, `none`; thiếu thì là `none`), có ở catalog, schema, `detect`, 9 preset.
- Pack `forms-react` và `forms-vue`: thay ô form, thêm `schema.ts` (zod), unit test và `e2e/forms.spec.ts`.
- CI: thêm `nest-react-noforms` và `nest-react-bare` để đủ 4 tổ hợp của FM-08.

### Khác với thiết kế

- Mỗi thư viện chỉ được gợi ý ở framework có pack. TanStack Form cho React (chỉ có khi `detect` hoặc viết tay) được báo là chưa sinh.
- Giữ `maxlength="200"` nên gõ hay dán quá dài bị cắt, không báo lỗi; giới hạn trong schema là lớp chặn thứ hai.
- Schema đếm theo UTF-16: chặt hơn hoặc bằng server (100 emoji là tối đa).
- Không cần thêm chuỗi i18n: nhãn câu hỏi nằm trong catalog.
- Đổi kỳ vọng test cũ: danh sách pack (`fastapi`, `gin`, `spring`), so sánh preset Vue với React, golden của `detect`, snapshot; `scaffold-web-ui` đặt `forms: none` và UI-07 xét thêm `frontend.forms`.

### Test

| Nhóm | Kết quả |
|---|---|
| CLI (`pnpm test`) | 1222/1222 (100%); coverage statements 96,97%, branches 92,58%, functions 98,47%, lines 98,39% |
| Project sinh ra: lint, typecheck, unit, build | Đạt 7 biến thể: Next.js, Next.js không `shadcn`, React, React không form (có và không `shadcn`), Vue, Nuxt |
| Coverage form trong project sinh | `item-form`/`ItemForm`, `schema.ts`: 100% |
| e2e Playwright | 7/7 biến thể: Next.js 8/8, Next.js không `shadcn` 8/8, React 7/7, Vue 7/7, Nuxt 8/8, hai bản không form 5/5; `smoke.spec.ts` không sửa |
| Round 2 (Chrome, React) | Lỗi cạnh ô nhập, focus, thêm item, toast; console không có lỗi của app |
| Round 3 (Playwright, React và Nuxt) | 320 px sáng/tối, server 500 giữ nội dung, gửi 3 lần liền chỉ 1 `POST`, bấm trước khi tải xong script |

Round 3 phát hiện nút Add lệch 3 px khi form báo lỗi (bản shadcn); đã sửa bằng cách đặt ô nhập và nút chung một hàng, đo lại lệch 0 px. Không thêm test lưu cho lỗi hiển thị này.

Case: FM-01..08 đạt (FM-08 đạt ở máy, hai job CI mới chưa chạy lần nào).

**Chưa test:** image Docker và compose, `scaffold-e2e` trên CI, `forms.spec.ts` với backend FastAPI, Spring, Gin, preset Expo, biến thể Sentry, Next.js không form.

### Review độc lập

| # | Phát hiện | Xử lý |
|---|---|---|
| 1 | CI: 4 dòng đổi web sang Vue/Nuxt vẫn giữ `forms: react-hook-form`, nên không chạy `forms-vue` | Sửa workflow. Test chạy đúng đoạn lệnh sửa manifest cho từng dòng matrix |
| 2, 3 | `forms.spec.ts` chạy axe khi chưa tắt transition, chỉ ở theme sáng | Tắt transition, chạy cả sáng và tối |
| 4 | Bấm đúp chậm khi API trả nhanh có thể hiện "Enter a title." sau khi đã lưu (suy luận từ code) | Không sửa: gửi ô trống báo lỗi là đúng thiết kế |
| 5 | `CLAUDE.md` của project không ghi thư viện form | Thêm vào dòng Frontend, có test |
| 6 | `schema.ts`, `forms.spec.ts` của hai pack có thể lệch nhau | Test so sánh hai file |

Bổ sung thêm test dán ký tự NUL vào form (FM-02).

Sau khi sửa: CLI 1247/1247 (100%), coverage không đổi (96,97 / 92,58 / 98,47 / 98,39). Next.js, Next.js không `shadcn`, React, Vue, Nuxt đạt lint, typecheck, unit, build; e2e 43/43 (9, 9, 8, 8, 9). Không chạy lại hai biến thể không form vì không dùng pack form.

### Lưu ý vận hành

- Không có biến môi trường hay migration mới. CHANGELOG (bước phát hành) phải ghi: CLI cũ không đọc được manifest có `frontend.forms`.

## 11. Kết quả P3 (2026-12-26)

### Đã làm

- Skill `cc:ui` (`SKILL.md`, `references/screens.md`); `dev-implement` và `dev-workflow` trỏ tới.
- Agent khác: `docs/ai-rules/ui.md` (en, vi), có trong `index.json` và `rules.json`; `workflow.md` trỏ tới. Sinh cho mọi dự án, mô tả ghi rõ chỉ dùng khi task có màn hình.
- `architecture`: bảng chọn cách cập nhật trực tiếp (3.6).
- README hai bản: skill mới và các công cụ tuỳ chọn. Lệnh cài shadcn đã đối chiếu tài liệu chính thức; lệnh cài `frontend-design` chưa đối chiếu.
- 4 case eval: `ui-screen-uses-components` (SK-01), `ui-not-for-backend` (SK-02), `ui-waits-for-plan-approval` (SK-03), `architecture-realtime-polling` (RT-04).

### Khác với thiết kế

- `scaffold` không đổi: skill đó không làm màn hình.
- Kỳ vọng test cũ đổi vì có thêm một file quy tắc: danh sách file ở `agent-files.test.ts` (8 thành 9) và hai snapshot.

### Test

| Nhóm | Kết quả |
|---|---|
| CLI (`pnpm test`) | 1251/1251 (100%); coverage statements 96,97%, branches 92,58%, functions 98,47%, lines 98,39% |
| typecheck, lint, `validate.py`, `node --test scripts/` | Đạt (30/30) |
| Eval | SK-01, SK-02, RT-04 đạt (1 lượt mỗi case); SK-03 đạt 3/3 |

Hai lượt đầu SK-03 fail do case viết sai: judge chỉ đọc tin nhắn cuối nhưng tiêu chí đòi nội dung plan, và đòi trạng thái "rỗng" ở màn chi tiết. Đọc plan agent viết ra thì đúng yêu cầu; đã sửa tiêu chí, thêm grader `uses-ui` và chặn thư mục `src/features`.

Round 2 và 3 (trình duyệt): không áp dụng, P3 không đổi code giao diện.

**Chưa test:** eval cũ của `dev-workflow`, `dev-implement`, `architecture` sau khi sửa skill (nên chạy ở bước phát hành); `ui` trên dự án Vue/Nuxt thật.

### Lưu ý vận hành

- Dự án dùng agent khác Claude Code nhận `ui.md` khi chạy `cc-ai-stack update`. CHANGELOG cần ghi.

### Review độc lập P3

| # | Phát hiện | Xử lý |
|---|---|---|
| 1 | SK-03 chỉ kiểm hai thư mục, code ghi chỗ khác vẫn đạt | Grader: không `Write`/`Edit` nào dưới `apps/`, có ghi `docs/plan*.md` |
| 2 | SK-01 chỉ dựa vào lời agent | Grader: code ghi ra có import `components/ui/table` và `lib/api` |
| 3 | Skill chưa nhắc `tw-animate-css` | Thêm |
| 4 | Dự án cũ không có đường lấy giao diện mới | Thêm mục hướng dẫn trong skill (chưa thử trên dự án thật) |
| 5 | Màn mới không bị yêu cầu test | Thêm, cả ở `ui.md` |
| 6 | `shadcn add` thêm gói với `^` | Skill và `ui.md` nhắc ghim phiên bản |
| 7 | Plan ghi thiếu một lượt fail của SK-03 | Sửa |

Thêm: SK-02 kiểm API có đổi, RT-04 kiểm `docs/architecture.md`.

Sau khi sửa: CLI 1251/1251 (100%), coverage không đổi; `validate.py` đạt. Eval: SK-01, SK-02, RT-04 đạt (1 lượt); SK-03 đạt 5/6. Lượt không đạt: agent dừng để duyệt ma trận test trước khi viết plan, không sửa code.

