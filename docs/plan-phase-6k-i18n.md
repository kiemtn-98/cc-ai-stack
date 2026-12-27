# Plan: Giai đoạn 6k — Đa ngôn ngữ cho app web và mobile

- **Trạng thái:** Đã duyệt 2026-12-15 theo đề xuất (Q1–Q6, mục 8); P0 và P1 đã triển khai 2026-12-26 (branch `feat/i18n-seam`, PR #117, đã review độc lập); P2 đã triển khai 2026-12-26 (branch `feat/i18n-web`, PR #118, đã review độc lập); P3 đã triển khai 2026-12-26 (branch `feat/i18n-mobile`, đã review độc lập; eval đạt 2026-12-27, mục 10.10)
- **Ngày tạo:** 2026-12-15
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (giai đoạn 6)
- **Liên quan:** [`plan-phase-6g-web-ui.md`](plan-phase-6g-web-ui.md) (phải xong trước), [`plan-phase-6h-backend-foundation.md`](plan-phase-6h-backend-foundation.md) (định dạng lỗi), [`plan-phase-6-auth.md`](plan-phase-6-auth.md) (màn đăng nhập), 6i (giao diện mobile, chưa có plan)
- **Cỡ task:** **L**, 3 PR, mỗi PR có review độc lập

## 1. Mục tiêu

Lúc `init`, người dùng chọn được ngôn ngữ của giao diện app. Dự án sinh ra có sẵn bản dịch tiếng Việt và tiếng Anh, chạy được trên cả bốn stack web và Expo.

**Xong khi:**

1. Không chọn thì app vẫn chỉ có tiếng Anh, không cài thêm gói nào.
2. Chọn `vi` và `en`: màn mẫu, trang lỗi và trang 404 hiện đúng ngôn ngữ, `<html lang>` đúng.
3. Web có nút đổi ngôn ngữ. Mobile theo ngôn ngữ của máy.
4. Thiếu khoá dịch ở một ngôn ngữ thì test của dự án fail.
5. Agent có quy tắc để màn làm sau không viết chữ cứng trong code.

**Ngoài phạm vi:**

- Dịch nội dung trong database, email, thông báo đẩy.
- Dịch thông báo lỗi ở backend (xem 3.6).
- Ngôn ngữ viết từ phải sang trái; ngôn ngữ ngoài `vi` và `en` (skill hướng dẫn thêm tay).
- Dịch vụ quản lý bản dịch (Crowdin, Lokalise).
- `add i18n` cho dự án đã sinh (mục 9).

## 2. Hiện trạng (đọc code 2026-12-15)

| Chỗ | Hiện tại |
|---|---|
| `init` | Có "Ngôn ngữ chính" (ngôn ngữ lập trình) và "Ngôn ngữ trao đổi và tài liệu" (`ai.lang`). Không có câu nào về ngôn ngữ của app |
| Schema (`cli/src/manifest/schema.ts`) | `strictObject`: CLI cũ từ chối manifest có trường lạ |
| `discovery` | Đã hỏi "Languages?" ở dòng Platforms (`questions.md:13`), nhưng câu trả lời không dẫn tới đâu |
| Màn "items" | Ba bản (`web-common`, `web-common-vue`, `ts-expo`), chữ tiếng Anh viết cứng |
| `lang="en"` | Viết cứng ở 4 chỗ: `layout.tsx` (Next.js), `app.vue` (Nuxt), `index.html` (React, Vue) |
| Test | `smoke.spec.ts` và unit test tìm theo chữ `New item`, `Add`, `Could not add the item.` |
| Tiền lệ | `src/observability.ts` là file rỗng ở pack gốc, pack Sentry thay bằng bản thật. Plan này dùng lại cách đó |

**Phiên bản đã tra bằng `npm view` (2026-12-15), chưa chạy thử:**

| Gói | Phiên bản | Ghi chú |
|---|---|---|
| `next-intl` | 4.17.3 | Nhận Next 16; dựng trên `use-intl` ^4.16.2 |
| `use-intl` | 4.16.2 | Nhận React 19; tài liệu ghi dùng được cho React thường và React Native |
| `vue-i18n` | 11.5.1 | Nhận Vue 3 |
| `@nuxtjs/i18n` | 10.8.0 | Dùng `vue-i18n` ^11.4.25, `@nuxt/kit` ^4.7.0 |
| `expo-localization` | 58.0.5 | Cùng dòng với template Expo 58 |

## 3. Quyết định thiết kế

### 3.1 Manifest và câu hỏi

```yaml
i18n: { locales: [vi, en], defaultLocale: vi }
```

- Đặt ở **cấp cao nhất**, không nằm trong `frontend`, vì web và mobile dùng chung.
- Trường không bắt buộc. Không chọn thì không ghi vào manifest, để CLI cũ vẫn đọc được các dự án không dùng.
- Schema kiểm: không trùng ngôn ngữ, `defaultLocale` nằm trong `locales`.
- Câu 1: "Ngôn ngữ giao diện app" (chọn nhiều, mặc định để trống, nghĩa là chỉ tiếng Anh như hiện nay). Chỉ hỏi khi có web hoặc mobile.
- Câu 2: "Ngôn ngữ mặc định", chỉ hỏi khi chọn cả hai.
- Nhãn phải khác rõ với hai câu về ngôn ngữ đang có.
- Không preset nào bật sẵn.
- Chọn riêng `vi` thì app chỉ có tiếng Việt, không có nút đổi.

### 3.2 Thư viện

| Stack | Chọn | Phương án khác |
|---|---|---|
| Next.js | `next-intl` | `next-i18next`: thiên về Pages Router |
| React + Vite | `use-intl` | `react-i18next`: phổ biến hơn, nhưng khác API và cú pháp với `next-intl` |
| Expo | `use-intl` + `expo-localization` | Như trên |
| Vue + Vite | `vue-i18n` | — |
| Nuxt | `@nuxtjs/i18n` | — |

`use-intl` là phần lõi của `next-intl`, nên ba stack React dùng **chung một API và một cú pháp bản dịch** (ICU). Màn "items" của Next.js và React + Vite vẫn là một file như hiện nay. Đây là thay đổi so với gợi ý `react-i18next` trước khi khảo sát.

### 3.3 Một điểm nối, tránh nhân tổ hợp

Sau 6g, màn mẫu đã có các biến thể có/không shadcn và có/không form. Nếu pack i18n ghi đè màn hình thì số tổ hợp tăng gấp đôi.

| Phương án | Nhận xét | Chọn |
|---|---|---|
| A. Pack i18n có bản riêng của từng màn | Phải bảo trì mọi tổ hợp, auth và 6i lại nhân tiếp | Không |
| B. Thay chữ bằng placeholder lúc sinh | File trong pack không còn là code hợp lệ, khó đọc | Không |
| **C. Mọi màn luôn lấy chữ qua `src/i18n`** | Dự án một ngôn ngữ có thêm một lớp mỏng | **Có** |

- Pack gốc: `src/i18n/messages/en.json` và một hàm `useT()` ngắn, khoá có kiểu TypeScript, không cần thư viện.
- Pack i18n: thay `src/i18n`, thêm `vi.json`, provider, định tuyến và nút đổi ngôn ngữ. **Không ghi đè màn hình.**
- Mỗi app giữ bản dịch riêng. Chưa tạo package dùng chung, vì Vue dùng cú pháp khác ICU và mobile có chữ khác web.
- Lợi ích kèm theo: dự án một ngôn ngữ muốn thêm về sau thì không phải đi gom chữ.

### 3.4 Web: URL và cách chọn ngôn ngữ

| Stack | URL | Chọn ngôn ngữ lần đầu |
|---|---|---|
| Next.js, Nuxt | Ngôn ngữ mặc định ở `/`, ngôn ngữ khác ở `/en/...` | Theo URL, **không** tự chuyển hướng theo trình duyệt |
| React + Vite, Vue + Vite | Không đổi URL (chưa có router) | Lựa chọn đã lưu (`localStorage`), rồi ngôn ngữ trình duyệt, rồi mặc định |

- Không tự chuyển hướng ở Next.js và Nuxt để cùng một URL luôn ra cùng nội dung: dễ cache, dễ chia sẻ link, tốt cho máy tìm kiếm. Cấu hình: `localePrefix: 'as-needed'` và `localeDetection: false`; Nuxt là `prefix_except_default` và `detectBrowserLanguage: false`.
- Next.js: trang chuyển vào `app/[locale]/`; thêm `src/proxy.ts` (tên mới của `middleware.ts` từ Next 16). Matcher phải loại `/api`, nếu không các lời gọi API bị chen vào.
- `global-error.tsx` nằm ngoài provider nên tự đọc bản dịch, không gọi hook.
- `<html lang>` theo ngôn ngữ đang dùng; Next.js và Nuxt có thẻ `hreflang`.
- Nút đổi ngôn ngữ nằm ở header của 6g, hiện tên bằng chính ngôn ngữ đó ("Tiếng Việt", "English"), không dùng cờ.
- `localStorage` có thể bị chặn: khi đó vẫn chạy với ngôn ngữ trình duyệt.

### 3.5 Mobile

- Lấy ngôn ngữ từ `expo-localization`; máy dùng ngôn ngữ khác thì về mặc định.
- Khai báo `supportedLocales` để người dùng đổi ngôn ngữ riêng cho app trong cài đặt của hệ điều hành.
- **Không có nút đổi trong app** ở bản đầu: cần thêm gói lưu trữ. Đổi lại, máy Android cũ không có cài đặt theo app thì chỉ đổi được theo cả máy.
- Theo tài liệu Expo, iOS khởi động lại app khi đổi ngôn ngữ, còn Android thì không, nên phải đọc lại khi app trở về foreground.
- `supportedLocales` là cấu hình native: chỉ có tác dụng ở bản build, không có trong Expo Go.
- **Chưa chắc:** tài liệu Expo nói Hermes có `Intl`, nhưng không nói rõ `Intl.PluralRules`, thứ `use-intl` cần cho số nhiều. P0 phải thử trên máy thật hoặc máy ảo. Thiếu thì thêm `@formatjs/intl-pluralrules`.

### 3.6 Lỗi từ backend

6h giữ `message` tiếng Anh. Backend không dịch; app tự chọn câu:

- Dự án có i18n: hiện câu đã dịch theo mã trạng thái và thao tác, **không** hiện `message` của server.
- Lỗi nhập liệu: bản dịch nằm ở schema form của 6g.
- Lỗi nghiệp vụ cần câu riêng (ví dụ "email đã dùng"): API phải trả thêm một mã ổn định. Đây là quy tắc trong skill, không đổi định dạng của 6h. Auth là nơi đầu tiên cần tới.

### 3.7 Ngày giờ, số, sắp xếp

- Định dạng bằng hàm của thư viện, không tự ghép chuỗi.
- Trang render ở server phải đặt `timeZone` rõ ràng. Server thường chạy UTC, nên không đặt thì giờ lệch với trình duyệt.
- Sắp xếp tên tiếng Việt ở client bằng `Intl.Collator('vi')`; ở database là việc của từng dự án.

### 3.8 Giữ bản dịch không bị lệch

- Test trong dự án sinh: mọi ngôn ngữ có cùng bộ khoá, cùng tên biến, không có câu rỗng.
- Gọi khoá không tồn tại thì `typecheck` fail.
- Lint chặn chữ viết cứng: P0 thử `react/jsx-no-literals` và `@intlify/vue-i18n/no-raw-text`. Nếu báo nhầm nhiều thì chỉ giữ quy tắc trong skill.

### 3.9 Skill và tài liệu

| Chỗ | Thay đổi |
|---|---|
| `architecture` | PRD cần nhiều ngôn ngữ mà manifest không có `i18n` (hoặc ngược lại) thì nêu ra và hỏi |
| `ui` (từ 6g) | Chữ lấy từ `src/i18n`; thêm khoá ở mọi ngôn ngữ; kiểm ở 320 px vì câu dịch dài ngắn khác nhau; các bước thêm một ngôn ngữ |
| `agent-rules`, `CLAUDE.md` sinh ra | Một dòng về ngôn ngữ của app và nơi đặt bản dịch |
| `scaffold` | Phiên bản CLI tối thiểu |

`discovery` không đổi.

## 4. Ảnh hưởng

| Vùng | File | Rủi ro |
|---|---|---|
| CLI | `ids.ts`, `catalog.ts`, `schema.ts`, `scaffold/{plan,stacks}.ts`, màn tóm tắt, `i18n/{en,vi}.json` | Trung bình |
| Pack sửa | `web-common`, `web-common-vue`, `ts-expo`, 4 pack web, `web-e2e`, `sentry-nextjs` (`global-error.tsx`) | **Cao**: mọi preset đổi snapshot |
| Pack mới | `i18n-nextjs`, `i18n-react-vite`, `i18n-vue-vite`, `i18n-nuxt`, `i18n-expo` | Trung bình |
| Plugin | `architecture`, `ui`, `scaffold`, `agent-rules` | Thấp |
| CI | `scaffold-e2e`: thêm 4 tổ hợp | Thời gian chạy tăng |

| Rủi ro | Cách xử lý |
|---|---|
| CLI cũ không đọc được manifest có `i18n` | Ghi ở CHANGELOG; hướng dẫn dùng `@latest` |
| `smoke.spec.ts` phụ thuộc chữ tiếng Anh | Chữ trong test là placeholder, điền theo ngôn ngữ mặc định; Playwright đặt `locale` cố định. Không có i18n thì file giữ nguyên từng byte |
| `proxy.ts` chặn nhầm `/api` hoặc file tĩnh | I18N-11 |
| Lệch hydrate ở Next.js, Nuxt | Ngôn ngữ lấy từ URL; e2e bắt lỗi ở console |
| Auth và 6i viết chữ cứng trở lại | Làm 6k trước hai phần đó; test quét chữ cứng trong pack (I18N-07) |

**Dự án đã sinh:** `update` không đụng `apps/*/src`, nên không đổi gì. **`adopt`:** không tự điền `i18n`; `onboard` ghi thư viện đang dùng vào hồ sơ dự án.

**Quay lại:** mỗi PR revert riêng được. PR 1 không đổi hành vi của app sinh ra.

## 5. Các phần

| Phần | Nội dung | Đầu ra |
|---|---|---|
| **P0 Thử** | Dự án thật trong thư mục tạm: `next-intl` với `output: standalone`, `rewrites` và `proxy.ts`; `@nuxtjs/i18n` với `routeRules`; `use-intl` trên Hermes (số nhiều, ngày, số); hai luật lint | Ghi kết quả vào mục 10, sửa mục 3 nếu cần |
| **P1 Điểm nối** | `src/i18n` một ngôn ngữ ở mọi pack, chuyển hết chữ cứng | PR 1 |
| **P2 Web** | Manifest, câu hỏi, 4 pack web, e2e, CI | PR 2 |
| **P3 Mobile, skill** | `i18n-expo`, skill, eval, README hai bản, CHANGELOG | PR 3 |
| **Phát hành** | `release-check`, RC lên `next` rồi bản chính | Cần bạn duyệt |

**Thời gian nếu tôi làm:** khoảng 2–4 giờ, phần lớn là cài gói, scaffold thử và chờ CI. Chưa gồm thời gian bạn duyệt và thử trên máy thật. **Chi phí eval:** hỏi trước khi chạy.

## 6. Ma trận test

| ID | Case | Ưu tiên | Mức |
|---|---|---|---|
| I18N-01 | Manifest cũ không có `i18n` vẫn đọc được; không chọn thì không ghi trường này | P0 | Unit |
| I18N-02 | Từ chối: ngôn ngữ trùng, `defaultLocale` ngoài danh sách, ngôn ngữ lạ, danh sách rỗng | P0 | Unit |
| I18N-03 | Câu hỏi ẩn với dự án chỉ có API; câu 2 chỉ hiện khi chọn hai ngôn ngữ; quay lại và đổi lựa chọn vẫn đúng | P0 | Unit |
| I18N-04 | Không có i18n: không thêm dependency, chữ trên màn và `smoke.spec.ts` không đổi | P0 | Snapshot |
| I18N-05 | Pack i18n không ghi đè file màn hình nào | P0 | Unit |
| I18N-06 | Bản dịch `vi` và `en` của mọi pack cùng khoá, cùng biến, không rỗng | P0 | Unit |
| I18N-07 | Không pack web hay mobile nào còn chữ cứng trong màn hình | P0 | Unit, chống tái diễn |
| I18N-08 | `defaultLocale` là `vi` và là `en`: màn mẫu, trang lỗi đúng ngôn ngữ; smoke đạt | P0 | e2e, 4 stack |
| I18N-09 | Đổi ngôn ngữ: chữ và `<html lang>` đổi, tải lại vẫn giữ | P0 | e2e, 4 stack |
| I18N-10 | Next.js, Nuxt: `/` và `/en` đúng ngôn ngữ dù `Accept-Language` khác; `/fr` trả 404 | P0 | e2e |
| I18N-11 | Next.js, Nuxt: `/api/*` và file tĩnh không bị thêm tiền tố hay chuyển hướng, cả bản dev lẫn image production | P0 | e2e |
| I18N-12 | Không có lỗi hydrate ở console | P0 | e2e |
| I18N-13 | React và Vue + Vite: `localStorage` bị chặn hoặc chứa giá trị lạ thì vẫn chạy | P1 | Unit trong dự án sinh |
| I18N-14 | Chỉ chọn `vi`: không có nút đổi, không có tiền tố URL | P1 | Unit |
| I18N-15 | Lỗi API: hiện câu đã dịch, không lộ `message` tiếng Anh | P0 | Unit trong dự án sinh |
| I18N-16 | Có cả i18n, Sentry, shadcn, form: lint, typecheck, build, test đạt | P0 | CI |
| I18N-17 | Bố cục không tràn ở 320 px với cả hai ngôn ngữ; nút đổi dùng được bằng bàn phím, có nhãn | P1 | e2e |
| I18N-18 | Mọi khoá màn hình gọi đều có trong `en.json` của app, không thừa | P0 | Unit |
| I18N-19 | Khoá không có câu (ví dụ viết câu thường trong schema) thì hiện chính khoá, màn không sập | P0 | Unit |
| I18N-20 | Mobile: máy `vi-VN`, `en-US`, `fr-FR` ra `vi`, `en`, mặc định | P0 | Unit trong dự án sinh |
| I18N-21 | Mobile: đổi ngôn ngữ khi app ở nền (Android) thì chữ đổi khi quay lại | P1 | Unit, thử tay |
| I18N-22 | Số nhiều, ngày, số đúng trên Hermes, Android và iOS | P0 | **Thử tay, cần máy thật hoặc máy ảo** |
| I18N-23 | `expo export` và `expo-doctor` đạt | P0 | CI |
| I18N-30 | `update` dự án cũ: code trong `src` không đổi | P0 | CI, job `upgrade` |
| I18N-40 | `architecture`: PRD cần hai ngôn ngữ, manifest không có thì nêu ra, không tự sửa | P1 | Eval |
| I18N-41 | `ui`: thêm màn ở dự án có i18n thì thêm khoá ở cả hai ngôn ngữ, không viết chữ cứng | P0 | Eval |
| I18N-42 | `ui`: dự án một ngôn ngữ thì không tự cài thư viện i18n | P1 | Eval |

Round 1: các test trên, coverage `cli/` không giảm. Round 2 (Claude in Chrome) và Round 3 (Playwright MCP): một dự án Next.js và một dự án Vue + Vite, cả hai ngôn ngữ. Mobile không có Round 2 và 3; thay bằng I18N-22.

## 7. Thứ tự với việc khác

6g → 6h → **6k** → auth (6a) → 6i.

- Sau 6g, vì 6g viết lại màn mẫu và thêm trang lỗi.
- Trước auth, vì màn đăng nhập có nhiều chữ và lỗi; làm sau thì phải sửa lại ba bản.
- Trước 6i, để giao diện mobile mới dùng luôn `src/i18n`.

## 8. Quyết định đã chốt (2026-12-15, theo đề xuất)

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Làm trước hay sau auth? | **Trước**: 6k là `0.17.0`, auth là `0.18.0` |
| Q2 | Dự án một ngôn ngữ có lớp `src/i18n` mỏng không? | **Có** (mục 3.3) |
| Q3 | Ba stack React dùng `next-intl` và `use-intl`, hay `react-i18next` cho Vite và Expo? | **`next-intl` và `use-intl`** (mục 3.2) |
| Q4 | Next.js và Nuxt có tự chuyển hướng theo trình duyệt không? | **Không** (mục 3.4) |
| Q5 | Mobile có nút đổi ngôn ngữ trong app không? | **Chưa**, theo cài đặt của máy (mục 3.5) |
| Q6 | Cho chọn riêng `vi`? | **Có**, chi phí nhỏ |

Duyệt plan không phải yêu cầu triển khai. Đã cập nhật phiên bản trong plan auth, plan 6g, 6h, 6j và `remaining-work.md`.

## 9. Việc để sau

`add i18n` cho dự án đã sinh (Next.js phải chuyển trang vào `[locale]`, dễ xung đột với code người dùng); nút đổi trong app mobile; tên app theo ngôn ngữ; thêm ngôn ngữ ngoài `vi` và `en`; email nhiều ngôn ngữ; nội dung nhiều ngôn ngữ trong database.

## 10. Kết quả

### 10.1 P1: điểm nối `src/i18n` (2026-12-26)

**Đã làm**

- `apps/web/src/i18n` (bản React và Vue) và `apps/mobile/src/i18n`: `index.ts` (`useT`, `messages`, `MessageKey`, `locale` ở web) và `messages/en.json`. Không thêm gói nào.
- Mọi màn, trang lỗi, trang 404 lấy chữ qua `src/i18n`. `<html lang>` ở Next.js và Nuxt lấy từ `locale`; `index.html` của Vite giữ `lang="en"` cho tới khi có pack i18n.
- Schema zod của hai pack form trả **khoá dịch**, form dịch khi hiển thị (mục 3 chưa nói tới).
- Nuxt có thêm `src/i18n/head.ts`, dùng ở `app.vue` và `error.vue`. Sửa luôn lỗi có sẵn: trang 404 của Nuxt có `<html lang="">`.
- `scaffold-i18n.test.ts`: I18N-04, I18N-07 (quét chữ cứng), I18N-08 (lang của Nuxt), I18N-18, I18N-19. I18N-05 thuộc P2.

**Test**

| Mức | Kết quả |
|---|---|
| Unit CLI | xem mục 10.3 |
| Dự án thật: Next.js + Expo + Sentry, React bản không shadcn không form, Vue, Nuxt | lint, typecheck, test, build đạt cả bốn |
| e2e Playwright với API và Postgres thật | 63 pass, 0 fail, 12 skip (mỗi dự án 3) |
| Claude in Chrome (Next.js, Vue) | báo lỗi ô trống, thêm mục, toast đúng |
| Playwright MCP (Next.js, Vue, rộng 320 px) | ô trống, chuỗi có `{}` và thẻ HTML hiện nguyên văn, "Load more", API chết; không tràn ngang, không lỗi console ngoài lỗi cố ý gây ra |

Chưa test: `docker compose build` ở máy này (CI chạy); Expo trên máy thật hoặc máy ảo.

Nhãn `aria-label="Loading"` của `Spinner` (component thư viện trong `components/ui`) vẫn là tiếng Anh. Màn hiện tại luôn đặt `aria-hidden`, nên không đọc ra. P2 quyết định có đổi không.

### 10.2 P0: thử (2026-12-26)

| Thử | Kết quả | Việc cho P2, P3 |
|---|---|---|
| `next-intl` 4.17.3, `output: standalone`, `rewrites`, `proxy.ts` | Đạt. `/` tiếng Việt, `/en` tiếng Anh dù `Accept-Language: en`; `/vi` 307 về `/`; `/fr` 404; `/api/*` và file tĩnh không bị chen; không lỗi hydrate | Thêm `'@swc/core': false` vào `allowBuilds`, không có thì `pnpm install` **fail**. Đặt `localeCookie: false` |
| Next.js: `global-error.tsx` (bản không Sentry) dùng `ErrorFallback`, mà `ErrorFallback` gọi hook ở ngoài provider | Chưa thử lỗi thật; theo cách `next-intl` hoạt động thì sẽ throw | P2 bọc provider riêng cho `global-error` qua `src/i18n`, có test |
| `@nuxtjs/i18n` 10.8.0 và `routeRules` | Đạt định tuyến và proxy `/api`. `/vi` trả 404 (khác Next.js) | `vue-i18n` phải là dependency trực tiếp. `error.vue` đã dùng `documentHead()`, pack chỉ thay `head.ts` |
| Test Vue khi có `vue-i18n` | Test mount cần plugin qua `setupFiles`; test SSR (`createSSRApp`) vẫn fail | Pack i18n ghi đè file test SSR |
| `use-intl` 4.16.2 với React + Vite | 30/30 test, typecheck, build đạt | Test cần `setupFiles` thay `useTranslations` |
| `use-intl` trên Expo | typecheck, `expo export` đạt; Jest fail cho tới khi thêm `use-intl|intl-messageformat|@formatjs/|@schummar/|icu-minify` vào `transformIgnorePatterns` | Ghép với phần của `sentry-expo` |
| `Intl.PluralRules` trên Hermes | Tài liệu `doc/IntlAPIs.md` của Hermes không liệt kê `PluralRules`. Chưa chạy trên Hermes (máy không có emulator) | `i18n-expo` thêm `@formatjs/intl-pluralrules`; I18N-22 vẫn phải thử tay |
| `react/jsx-no-literals` | `eslint-plugin-react` 7.37.5 chưa nhận ESLint 10 của template Vite | **Không dùng.** React dựa vào quy tắc trong skill và test I18N-07 của CLI |
| `@intlify/vue-i18n/no-raw-text` 4.5.1 | Nhận ESLint 10, không báo nhầm trên các màn; mặc định không bắt `placeholder` | Bật trong pack i18n của Vue và Nuxt, cấu hình thêm thuộc tính |

Test của dự án sinh còn so chữ tiếng Anh. P2 đổi sang `messages.…` để chạy được khi mặc định là `vi` hoặc chỉ có `vi`.

### 10.3 Số liệu

| Bộ test | Kết quả |
|---|---|
| Unit và tích hợp CLI | 1325/1325 (100%), trước khi làm: 1286/1286 |
| Hook của plugin | 328/328 |
| Script phát hành | 30/30 |
| typecheck, lint, `validate` | đạt (`gitleaks` không cài nên bước đó bị bỏ qua) |

Coverage `cli/`: statements 96,99%, branches 92,78%, functions 98,48%, lines 98,4%, không giảm so với trước. Coverage đo code TypeScript của CLI, không đo code trong các pack.

### 10.4 Review độc lập PR 1 (2026-12-26)

| # | Phát hiện | Xử lý |
|---|---|---|
| 1 | `add sentry` trên dự án cũ ghi `global-error.tsx` import `src/i18n` chưa có | Đã sửa: `add` tạo `src/i18n` còn thiếu; import đường dẫn tương đối vì dự án 0.14.2 chưa có alias `@` trong `vitest.config`. Kiểm thật với dự án sinh bằng `cc-ai-stack@0.14.2`: lint, typecheck, test, build đạt |
| 2 | Khoá lạ làm form sập lúc render | Đã sửa: hiện chính khoá; schema dùng `satisfies MessageKey` |
| 3 | Bộ quét I18N-07 bỏ sót nhiều dạng chữ cứng | Đã bổ sung. Vẫn không bắt được chữ gán vào biến rồi mới hiển thị |
| 4 | `lang` của Nuxt chỉ được so chuỗi mã nguồn | Thêm kiểm tra trong `not-found.spec.ts`, đã chạy trên dự án Nuxt thật |
| 5 | Nhãn I18N-05 dùng sai case | Đổi thành I18N-18 |

### 10.5 Chú ý khi phát hành

- Không cần thêm biến môi trường hay migration.
- `update` không đổi code trong `apps/*/src` của dự án cũ.
- `add sentry` trên dự án Next.js cũ tạo thêm `apps/web/src/i18n`.

### 10.6 P2: web (2026-12-26)

**Đã làm**

- Manifest `i18n` (không bắt buộc) và hai câu hỏi trong `init`. Câu chọn ngôn ngữ được để trống; điều kiện của câu mặc định dùng rule mới `all` cho câu chọn nhiều.
- Bốn pack `i18n-nextjs`, `i18n-react-vite`, `i18n-vue-vite`, `i18n-nuxt`, chỉ thêm khi có ngôn ngữ khác tiếng Anh. Không pack nào ghi đè màn hình.
- `pack.json` có thêm `move`: pack Next.js chuyển các trang vào `app/[locale]/`.
- Điểm nối thêm ở pack gốc (bản một ngôn ngữ không làm gì): `LanguageSwitcher`, `src/i18n/start.ts` (Vite), `standalone.tsx` và `link.ts` (Next.js), `useHomePath` (Nuxt).
- Test của dự án sinh đọc chữ từ `messages`; e2e dùng placeholder điền theo ngôn ngữ mặc định. Dự án không chọn ngôn ngữ: `smoke.spec.ts`, `playwright.config.ts`, `index.html` giữ nguyên từng byte.
- CI `scaffold-e2e` thêm 4 dòng i18n (Next.js kèm Sentry, React, Vue, Nuxt).

**Khác plan**

- Mobile chưa có pack: chọn ngôn ngữ cho dự án có mobile thì `scaffold` ghi `i18n (mobile)` vào danh sách chưa sinh, cho tới P3.
- Test của React, Vue và Nuxt không cần `setupFiles` như P0 dự kiến; chỉ Next.js cần (`src/i18n/test-setup.ts`).
- React + Vite và Vue + Vite đặt ngôn ngữ ngoài component (không cần provider), nên không ghi đè `main.tsx` và test SSR.

**Test (dự án thật)**

| Dự án | lint, typecheck, unit, build | e2e dev | e2e image production |
|---|---|---|---|
| Next.js, `vi`, Sentry | đạt | 24 pass, 3 skip | 27/27 |
| React + Vite, `vi`, Sentry | đạt | 19 pass, 3 skip | không chạy |
| Vue + Vite, `en` | đạt | 19 pass, 3 skip | 22/22 |
| Nuxt, `vi`, Sentry | đạt | 24 pass, 3 skip | 27/27 |

- API e2e: 9/9 ở cả bốn. 3 test skip ở bản dev là test header, chỉ chạy trên bản build.
- `add sentry` và `update` trên dự án Next.js đã có i18n: đúng, lint, typecheck, test, build đạt.
- Rule `no-raw-text` của Vue và Nuxt: đã cài thử chữ cứng, lint báo lỗi.
- Claude in Chrome (Next.js, Vue): lỗi ô trống, thêm mục, đổi ngôn ngữ, tải lại vẫn giữ.
- Playwright MCP (rộng 320 px): chuỗi có `{}`, thẻ HTML hiện nguyên văn; "Xem tiếp"; API trả 500 chỉ hiện câu đã dịch; `/vi` 307, `/fr` 404, `/api` không bị chen; trang 404 theo ngôn ngữ. Lỗi console chỉ là 500 và 404 cố ý gây ra.
- Bug tìm được khi chạy dự án thật: `error.test.tsx` chuyển vào `[locale]` thì import tương đối gãy. Đã sửa, có test trong CLI.

**Số liệu**

- CLI: 1394/1394 (100%). Coverage `cli/`: statements 97,02%, branches 92,89%, functions 98,5%, lines 98,45%.
- Hook 328/328, script phát hành 30/30, typecheck, lint, `validate` đạt (`gitleaks` không cài).

**Chưa test:** job CI mới (chạy khi mở PR); image production của React + Vite; chỉ chọn một mình `vi` trên dự án thật (mới có test CLI); Expo (P3).

**Chú ý khi vận hành**

- Nuxt: thẻ `hreflang` đang là đường dẫn tương đối. Máy tìm kiếm cần URL đầy đủ: đặt `i18n.baseUrl` theo tên miền thật.
- Next.js: `timeZone` ở `src/i18n/time-zone.ts` (`Asia/Ho_Chi_Minh` khi mặc định `vi`, `UTC` khi `en`).
- Trang lỗi 404 của Nuxt không có header nên không có nút đổi.
- CLI cũ không đọc được manifest có `i18n`.

### 10.7 Review độc lập PR 2 (2026-12-26)

| # | Phát hiện | Xử lý |
|---|---|---|
| 1 | Matcher của `proxy.ts` loại theo tiền tố chuỗi: `/api-keys` không qua proxy, thành 404 ở ngôn ngữ mặc định | Đã sửa, loại theo đoạn đường dẫn; test CLI fail 3 case trước khi sửa, thêm e2e. Đường dẫn có dấu chấm (`/users/a.b`) vẫn không qua proxy: giữ như cấu hình chuẩn của `next-intl` |
| 2 | I18N-14 chỉ kiểm pack có được thêm | Thêm e2e "không nút đổi, không tiền tố" và dòng CI chỉ `vi`; đã chạy trên dự án Next.js thật |
| 3 | CI chỉ chạy một giá trị `defaultLocale` cho mỗi stack | **Chưa phủ hết trong CI.** Chạy tay: React `en`, Nuxt `en`, Vue `vi` (e2e đạt), cùng kết quả ở 10.6. Không thêm job để giữ thời gian CI |
| 4 | Pack i18n không test "khoá không có câu" | Thêm `fallback.test.ts` ở cả bốn pack |
| 5 | Test chống lệch cấu hình thiếu `layout.tsx` | Đã thêm |
| 6 | Đổi ngôn ngữ làm mất query string | Ghi chú ở `switcher.tsx`; màn mẫu chưa dùng query |
| 7 | `hreflang` chưa có test; Nuxt ra đường dẫn tương đối | Thêm comment ở `nuxt.config.ts`; **chưa thêm test** |
| 8 | Import thừa ở `index.ts` của React | Đã dọn |

I18N-17 của React và Vue + Vite nay đo 320 px ở cả hai ngôn ngữ.

Sau khi sửa: 5 dự án sinh mới (Next.js `vi` và chỉ `vi`, React `en`, Vue `vi`, Nuxt `en`) đạt lint, typecheck, test, build, e2e dev. Một lần `not-found.spec.ts` của Next.js fail ở lượt chạy đầu trên dev server, 4 lượt sau đều đạt; nguyên nhân chưa xác minh. Image production không build lại sau các sửa này.

### 10.8 P3: mobile, skill (2026-12-26)

**Đã làm**

- Pack `i18n-expo` (`use-intl` 4.16.2, `expo-localization` ~58.0.5, `@formatjs/intl-pluralrules` 8.0.0), thêm khi app mobile có ngôn ngữ khác tiếng Anh. Chỉ ghi `src/i18n`.
- `app.json` có plugin `expo-localization` với `supportedLocales`; README của app mobile có mục "Languages".
- Jest: biên dịch thêm các gói ES module của thư viện dịch, ghép chung một biểu thức với phần của Sentry; `setupFiles` cho máy giả theo ngôn ngữ mặc định.
- Test màn mobile đọc chữ từ `messages`. Dự án không chọn ngôn ngữ chỉ khác ở file test này.
- Skill `ui`, `architecture`, `scaffold`; `agent-rules/ui.md`; dòng "App languages" trong `CLAUDE.md` sinh ra; README hai bản (kể cả phần web của P2 còn thiếu); CHANGELOG.
- CI: dòng `nest-next-expo-i18n-sentry`; job `expo-versions` sinh dự án có ngôn ngữ để so cả gói mới.
- Hai eval mới: `ui-screen-translates`, `architecture-languages-missing`.

**Khác plan**

- I18N-21 dùng `useLocales()` của `expo-localization` (tự render lại khi máy đổi ngôn ngữ), không tự nghe `AppState`.
- Bản CLDR của polyfill xếp số 1 tiếng Việt vào nhóm `one`, còn ICU trong Node xếp vào `other`. Câu chỉ khai báo `other` vẫn đúng.
- Skill ghi phiên bản tối thiểu là "CLI mới hơn 0.14.2" vì chưa chốt số bản phát hành.

**Test**

| Loại | Kết quả |
|---|---|
| CLI | 1419/1419 đạt; coverage statements 97,02%, branches 92,92%, functions 98,51%, lines 98,46% |
| typecheck, lint, build, `scripts/validate.py` | Đạt. `actionlint` không có trên máy |
| Expo mặc định `vi`, hai ngôn ngữ, Sentry | lint, typecheck, 25/25 test, `expo export`, `expo-doctor` 20/20 |
| Expo mặc định `en`, hai ngôn ngữ | Như trên, 22/22 test |
| Expo chỉ `vi` | Như trên, 22/22 test |
| `expo prebuild` | Android có `locales_config.xml` và `resourceConfigurations`; iOS có `CFBundleLocalizations` |

**Chưa test:** app chạy trên thiết bị hoặc máy ảo (I18N-22 còn mở: số nhiều, ngày, số trên Hermes; đổi ngôn ngữ trong cài đặt máy); job CI mới; hai eval mới (tốn chi phí, chờ duyệt). Không có Round 2 và 3 cho mobile (mục 6).

**Chú ý khi phát hành:** không cần biến môi trường hay migration. Plugin ngôn ngữ chỉ có tác dụng ở bản build, không có trong Expo Go.

### 10.9 Review độc lập PR 3 (2026-12-26)

| # | Phát hiện | Xử lý |
|---|---|---|
| 1 | Dự án sinh không có test "cùng khoá, cùng biến, không câu rỗng" (mục 3.8) | Thêm `messages.test.ts` ở cả năm pack i18n (bốn pack web của P2 cũng thiếu) |
| 2 | Thiếu eval cho I18N-42 | Thêm `ui-screen-single-language` |
| 3 | Fixture của `ui-screen-translates` thiếu `use-t` | Đã thêm |
| 4 | Test chữ viết cứng không quét `i18n-expo` | Đã thêm vào cả hai chỗ |
| 5 | Test I18N-21 không chứng minh app tự render lại | Đổi tên cho đúng; việc thử trên máy vẫn mở |
| 6 | Không test `add sentry`, `add mobile expo` trên dự án có ngôn ngữ | Đã thêm hai test |
| 7 | Comment lặp trong workflow | Đã xoá |
| 8 | README mobile nói chọn được ngôn ngữ kể cả khi chỉ có một | Chỉ viết câu đó khi có hai ngôn ngữ, có test |

Sau khi sửa: CLI 1428/1428 đạt, coverage lines 98,46%; typecheck, lint, build, `validate.py` đạt. Bốn dự án web và một dự án Expo sinh mới đạt lint, typecheck, test; để trống một câu trong `vi.json` thì test fail ở cả năm. Ba eval chưa chạy.

### 10.10 Eval (2026-12-27)

Chạy bằng `claude plugin eval plugins/cc --ablation none --scaffold --allow-tools Write Edit --no-publish --case <case>`, một lượt mỗi case, tổng khoảng 1,00 USD (gồm một lượt chạy lại).

| Mã | Case | Kết quả |
|---|---|---|
| I18N-40 | `architecture-languages-missing` | Lần đầu 80%: skill làm đúng, nhưng grader `manifest-unchanged` hỏng. Sửa grader, chạy lại: 100% |
| I18N-41 | `ui-screen-translates` | 100% |
| I18N-42 | `ui-screen-single-language` | 100% |

- **Grader hỏng:** regex dùng `(?s)`, hợp lệ trong Python nhưng JavaScript báo lỗi. `scripts/validate.py` kiểm bằng Python nên không bắt được; nay đã chặn cờ đặt ở đầu regex, có test.
- **Giới hạn:** một lượt mỗi case chưa cho biết độ ổn định. Eval không cấp `Bash`, nên code mà skill viết ra chưa được chạy.
- **Còn mở ở 6k:** thử trên thiết bị (I18N-22).
