# Plan: Giai đoạn 6i — Giao diện và form cho mobile (Expo)

- **Trạng thái:** Đã duyệt theo đề xuất (2026-12-27). P1 và P2 đã làm xong (mục 8, 9), đã merge (PR #130, #131); MUI-20 chưa thử
- **Ngày tạo:** 2026-12-27
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (giai đoạn 6)
- **Liên quan:** [`plan-phase-6g-web-ui.md`](plan-phase-6g-web-ui.md) (bản web), [`plan-phase-6k-i18n.md`](plan-phase-6k-i18n.md), [`plan-phase-6-auth.md`](plan-phase-6-auth.md)
- **Cỡ task:** **L**, chia 2 PR, mỗi PR có review độc lập. Không đụng backend, database hay deploy

## 1. Mục tiêu

App Expo sinh ra có giao diện gọn, dùng được ở cả sáng và tối, đủ trạng thái; form validate theo schema như bản web; agent có quy tắc để các màn làm sau giữ cùng một kiểu.

**Xong khi:**

1. Có bộ component nhỏ trong `src/components/ui` và màu trong một file; màn "items" và màn đăng nhập đều dùng chúng.
2. Sáng/tối theo máy; chữ đạt tương phản 4,5:1, viền ô nhập đạt 3:1.
3. Màn "items" đủ trạng thái đang tải, rỗng, lỗi có nút thử lại, kéo để tải lại.
4. Lỗi khi render hiện màn lỗi có nút thử lại và vẫn tới Sentry; đường dẫn lạ có màn 404.
5. Form báo lỗi cạnh ô nhập, đọc được bằng screen reader.
6. Hết lỗi "item đã lưu nhưng không hiện" (mục 2).
7. Skill `ui` dùng được cho màn Expo.

**Ngoài phạm vi:** dialog, bottom sheet, tab bar; icon; nút đổi sáng/tối hay ngôn ngữ trong app; e2e trên máy ảo (Maestro, Detox); form cho Flutter/native; sửa app đã sinh.

## 2. Hiện trạng (khảo sát 2026-12-27)

| Chỗ | Hiện trạng | Mức chắc chắn |
|---|---|---|
| Màu | Viết cứng trong `items-screen.tsx` và `auth/gate.tsx`, nền luôn `#fff`, trong khi `app.json` khai báo `userInterfaceStyle: automatic` | Đọc code |
| Chế độ tối | Chữ và ô nhập không đặt màu, nên lấy màu mặc định của hệ thống. Trên Android tối, chữ có thể thành trắng trên nền trắng | **Suy đoán**, cần thử trên máy |
| Tương phản | Chữ trắng trên nút `#208AEF`: 3,53:1. Viền `#999` trên trắng: 2,85:1. Đều dưới mức cần | Đã tính |
| **Lỗi có sẵn** | Thêm item khi danh sách đầu chưa tải xong: item đã lưu nhưng màn hiện "No items yet." 6g đã sửa ở web và ghi là chưa kiểm ở mobile | **Đã tái hiện** bằng test |
| Lỗi tải danh sách | Chỉ có dòng chữ, không có nút thử lại | Đọc code |
| Gọi API | `items/api.ts` có `call()` riêng, không có timeout; lỗi chỉ là `Request failed (<mã>)` | Đọc code |
| Lỗi render, 404 | Không có `ErrorBoundary` hay `+not-found`; dùng màn mặc định của Expo Router | Đọc code |
| Trùng lặp | `items-screen.tsx` và `auth/gate.tsx` mỗi file có nút và style riêng | Đọc code |
| Form | Ô trống thì bấm Add không có phản hồi gì | Đọc code |
| Skill `ui` | Mô tả ghi rõ không dùng cho màn Expo | Đọc code |

**Đã thử trong project tạm** (Expo 58.1.5, React Native 0.88.2):

| Thử | Kết quả |
|---|---|
| `react-hook-form` 7.94.0, `@hookform/resolvers` 7.0.29, `zod` 4.6.7 | Test, `expo export`, `expo install --check` đạt |
| `onPress={handleSubmit(...)}` | **Lỗi typecheck**; phải viết `onPress={() => void handleSubmit(...)()}` |
| Kích thước bundle Android (`.hbc`, chưa nén) | Gốc 2588 kB; thêm React Hook Form 2710 kB; thêm cả zod 3482 kB. `zod/mini` chỉ giảm 35 kB |

## 3. Thiết kế

### 3.1 Component

| Phương án | Ưu | Nhược | Chọn |
|---|---|---|---|
| **A. Component nhỏ tự viết bằng `StyleSheet`** | Không thêm gói native, chạy trong Expo Go, test được, dễ nâng SDK | Không có sẵn component phức tạp | **Có** |
| B. NativeWind | Viết class như web | Bản ổn định 4.2.7 xây cho Tailwind 3 trong khi web dùng 4; thêm cấu hình Metro và Babel phải theo mỗi SDK | Không |
| C. React Native Paper, HeroUI Native | Nhiều component | Kiểu riêng, khó khớp web; HeroUI kéo theo nhiều gói native | Không |

- `src/theme.ts`: `colors.light`, `colors.dark` và hook `useTheme()`. Giá trị là bản hex của `theme.css` ở web, nên hai app cùng tông. Đổi màu ở một chỗ.
- `src/components/ui/`: `Text`, `Button`, `Field` (nhãn, ô nhập, gợi ý, lỗi), `Alert`, `Spinner`, `Screen`. Chỉ làm thứ hai màn hiện có dùng tới.
- Vùng bấm cao tối thiểu 44 pt. Chữ theo cỡ chữ của máy, không tắt `allowFontScaling`.
- Không thêm icon và toast: icon cần `react-native-svg`; `sonner-native` cần 6 gói native. Kết quả thêm item đọc bằng `AccessibilityInfo.announceForAccessibility`.

### 3.2 Màn mẫu, API và lỗi

- Tách `items-screen.tsx` thành `item-form.tsx`, `item-list.tsx` và màn ghép, cùng props với bản web để pack form chỉ thay `item-form`.
- `src/lib/api.ts`: `ApiError`, timeout 15 giây, 204, dùng `authFetch`. Dùng `AbortController` như `session.ts`, vì chưa kiểm `AbortSignal.timeout` trên Hermes.
- Sửa lỗi ở mục 2 bằng `cancelQueries` trước `invalidateQueries`, như web, kèm test tái hiện.
- `ErrorBoundary` export từ `_layout.tsx`, báo lỗi qua `src/report-error.ts`; pack `sentry-expo` ghi đè file này, như web. `app/+not-found.tsx` có link về màn chính.
- `auth/gate.tsx` (cả bản rỗng ở `ts-expo` và bản đầy đủ ở `auth-expo`) dùng component mới, không đổi hành vi hay `session.ts`.

### 3.3 Form

Pack mới `forms-expo`: React Hook Form + zod, `schema.ts` giống hệt `forms-react` (có test so sánh hai file).

**Khi nào sinh:** theo `frontend.forms` đã có. Khác `none` thì app mobile có form React Hook Form, kể cả khi web là Vue; `none` thì dùng `item-form` đơn giản.

| Phương án | Nhận xét | Chọn |
|---|---|---|
| **Theo `frontend.forms`** | Không đổi manifest, không thêm câu hỏi | **Có** |
| Trường mới `mobile.forms` | `mobile` đang là một chuỗi, đổi cấu trúc làm hỏng manifest cũ | Không |

Màn đăng nhập không dùng pack form, giống web: chỉ thêm lỗi cạnh ô nhập bằng `Field`. Nhờ vậy auth và form không nhân tổ hợp.

### 3.4 Skill và quy tắc

- `cc:ui`: thêm phần Expo và `references/screens-expo.md`, sửa mô tả để nhận cả màn mobile. Bản `docs/ai-rules/ui.md` (en, vi) theo cùng nội dung.
- Eval: màn Expo gọi `ui` và dùng component có sẵn. Chạy lại các case `ui-*` hiện có vì mô tả đổi.

### 3.5 Dự án đã sinh

- `update` không đổi code trong `src` của app. `add mobile expo` thì sinh app mới có đủ phần này.
- `add auth self-jwt` chép `gate.tsx` mới, cần component mới. Vì vậy `MOBILES.expo.auth.foundation` phải thêm `src/theme.ts`, các file component và `src/lib/api.ts`; thiếu thì từ chối và nói rõ lý do.
- **Nên làm trước khi phát hành 6a.** Khi đó chưa bản npm nào sinh ra app có nền auth nhưng thiếu component. Làm sau thì những app đó không dùng được `add auth`.

## 4. Các phần

| Phần | Nội dung | Đầu ra |
|---|---|---|
| **P1 Giao diện** | 3.1, 3.2, nền auth (3.5), chữ mới cho `en` và `vi` | PR 1 |
| **P2 Form và skill** | 3.3, 3.4, README hai bản, CHANGELOG | PR 2 |

**Thời gian nếu tôi làm:** khoảng 2–3 giờ, phần lớn là cài gói, chạy test và chờ CI. Chưa gồm thời gian bạn duyệt và thử trên máy thật.

## 5. Ảnh hưởng và rủi ro

| Vùng | File |
|---|---|
| Pack | `ts-expo`, `auth-expo`, `sentry-expo`, `i18n-expo`; mới: `forms-expo` |
| CLI | `scaffold/stacks.ts` (`MOBILES.expo`), `scaffold/plan.ts` (danh sách pack), có thể `mobileJest` |
| Plugin | Skill `ui`, `agent-rules/*/ui.md`, eval |
| Test | `scaffold-expo*`, `scaffold-auth*`, `scaffold-i18n-mobile`, snapshot, 7 dòng `scaffold-e2e` có Expo |

| Rủi ro | Cách xử lý |
|---|---|
| Jest, react-native-web và máy thật khác nhau | Thử tay trên Android và iOS (MUI-20); ghi rõ phần chưa thử |
| Bundle tăng khoảng 0,9 MB (chưa nén) khi có form | Chọn `forms: none` thì không có. Ghi trong README |
| Coverage app mobile dưới ngưỡng | Component có test riêng; không hạ ngưỡng |
| `ErrorBoundary` nuốt lỗi, Sentry không nhận | MUI-09 |

**Quay lui:** revert PR. Không có migration hay biến môi trường mới.

## 6. Ma trận test

"Unit" là test nằm trong project sinh ra, trừ khi ghi CLI.

| ID | Case | Ưu tiên | Mức |
|---|---|---|---|
| MUI-01 | Thêm item khi danh sách đầu chưa tải xong: item vẫn hiện | P0 | Unit (đã có bản tái hiện, đang fail) |
| MUI-02 | Test hiện có của màn "items" và đăng nhập đạt, không sửa assertion | P0 | Unit |
| MUI-03 | Mọi cặp màu chữ/nền đạt 4,5:1, viền ô nhập đạt 3:1, ở cả sáng và tối | P0 | Unit, tính từ `theme.ts` |
| MUI-04 | Máy ở chế độ tối: nền, chữ, ô nhập, header đổi theo; đổi khi app đang mở | P0 | Unit, thử tay |
| MUI-05 | Không còn màu viết cứng ngoài `theme.ts` | P1 | CLI |
| MUI-06 | Đang tải, rỗng, lỗi; bấm thử lại thì tải lại; kéo để tải lại | P0 | Unit |
| MUI-07 | `api.ts`: lỗi có và không có JSON, 204, timeout, mất mạng, 401 được gia hạn | P0 | Unit |
| MUI-08 | Lỗi render: hiện màn lỗi, thử lại chạy tiếp, không lộ nội dung lỗi gốc | P0 | Unit |
| MUI-09 | Có Sentry: lỗi bị màn lỗi bắt được báo đúng một lần | P1 | Unit |
| MUI-10 | Đường dẫn lạ hiện màn 404, có link về | P1 | Unit |
| MUI-11 | Nút, ô nhập, lỗi có role, nhãn, trạng thái đúng; thêm xong có thông báo cho screen reader | P0 | Unit |
| MUI-12 | Đăng nhập: gửi đúp chỉ một request, giữ email khi lỗi, bàn phím không che nút | P0 | Unit, thử tay |
| MFM-01 | Trống, chỉ khoảng trắng: hiện lỗi cạnh ô, không gọi API | P0 | Unit |
| MFM-02 | 200 ký tự được, 201 và ký tự NUL bị chặn | P0 | Unit |
| MFM-03 | Server lỗi: giữ nội dung đã nhập. Bấm đúp: một request | P0 | Unit |
| MFM-04 | `schema.ts` của `forms-expo` và `forms-react` giống nhau | P1 | CLI |
| MFM-05 | Có pack form khi web là React hoặc Vue; `forms: none` thì không có gói form nào | P0 | CLI, CI |
| MUI-13 | Có đủ Expo + Sentry + i18n + form + auth: lint, typecheck, test, `expo export`, `expo-doctor` đạt | P0 | CI |
| MUI-14 | Mọi chữ có trong `en.json` và `vi.json`, không thừa | P0 | CLI |
| MUI-15 | `add mobile expo` và `add auth self-jwt` chạy được; app thiếu component thì `add auth` từ chối, không ghi gì | P0 | CLI, CI |
| MUI-16 | `update` dự án cũ: `apps/mobile/src` không đổi | P0 | CI |
| MSK-01 | "làm màn chi tiết đơn hàng cho app mobile" gọi `ui`, dùng component có sẵn | P0 | Eval |
| MSK-02 | Các case `ui-*` hiện có vẫn đạt | P0 | Eval |
| MUI-20 | Android và iOS: sáng, tối, cỡ chữ lớn nhất, TalkBack hoặc VoiceOver, bàn phím | P0 | **Thử tay, cần máy của bạn** |

- **Round 1:** các test trên; coverage `cli/` không giảm.
- **Round 2 (Chrome) và 3 (Playwright):** chạy bản Expo web của project sinh ra, với API thật: 320 px, sáng/tối, thêm item, mất mạng, server 500, đăng nhập. Expo web không thay được MUI-20.

## 7. Cần bạn quyết định

| # | Câu hỏi | Đề xuất |
|---|---|---|
| Q1 | Component tự viết bằng `StyleSheet`, hay NativeWind? | Tự viết (3.1) |
| Q2 | Form dùng React Hook Form + zod dù bundle tăng khoảng 0,9 MB? | Có: cùng cách làm và schema với web; tắt được bằng `forms: none` |
| Q3 | Form mobile theo `frontend.forms`, không thêm trường mới? | Có (3.3) |
| Q4 | Làm trước khi phát hành 6a? | Có (3.5) |
| Q5 | Bạn thử được MUI-20 trên máy nào? | Tối thiểu một máy Android bằng Expo Go. Không có thì ghi là chưa thử |

## 8. Kết quả P1 (2026-12-27)

**Đã làm:** mục 3.1, 3.2 và nền auth (3.5): `theme.ts`, sáu component trong `src/components/ui`, `lib/api.ts`, `item-form`/`item-list`/`items-screen`, màn lỗi, màn 404, `report-error.ts` (Sentry ghi đè), màn đăng nhập dùng component mới, chữ mới cho `en` và `vi`, `add auth` đòi các file nền mới.

**Khác với thiết kế:**

- Viền ô nhập (`input`) không lấy đúng giá trị của web: `theme.css` chỉ đạt 1,48:1, không đủ 3:1. Web chưa sửa trong task này.
- `add auth` kiểm thêm `items/api.ts` có import `../lib/api` (thay cho việc nhắc `authFetch`).
- Sửa hai assertion cũ của CLI cho khớp thiết kế: test scaffold không còn đòi mất cả `src/components` (chỉ đòi mất file mẫu), và `authFetch` nay nằm ở `lib/api.ts`. Stub `fetch` trong test của app thêm `text()`.

**Kiểm thử:**

| Loại | Kết quả |
|---|---|
| CLI | 1.611 test đạt (100%), coverage lines 98,5%, branches 92,9% |
| Project sinh ra (Expo + auth + Sentry + tiếng Việt) | 106/106 test đạt, lines 100%, branches 98,4%; typecheck, lint, `expo export`, `expo-doctor` 19/19 |
| Trình duyệt (Expo web, API và Postgres thật) | Chrome: đăng ký, thêm item, chế độ tối. Playwright ở 320 px: sai mật khẩu, 404, bấm đúp một request, server 500, mất mạng, thử lại, sáng và tối |
| Review độc lập | 7 phát hiện, sửa 6 (vùng an toàn đáy bị chừa hai lần, thiếu test màn lỗi và chế độ tối, màn lỗi không được đọc, link 404 nhỏ, giới hạn 15 giây không tính lúc gia hạn token) |

**Chưa kiểm:**

- MUI-20: chưa thử trên máy Android hay iOS (bàn phím, TalkBack/VoiceOver, cỡ chữ lớn, vùng an toàn).
- Expo web không chuyển `accessibilityHint`, `accessibilityState` và `announceForAccessibility` cho screen reader. Bản web này chỉ để phát triển.
- MUI-16: CI không có dòng `update` cho dự án có mobile; mới kiểm bằng test CLI (không file "tracked" nào nằm trong `apps/mobile/src`).

**Vận hành:** không thêm biến môi trường, gói hay migration. App mobile sinh trước bản này không chạy được `add auth self-jwt`.

## 9. Kết quả P2 (2026-12-27)

**Đã làm:** pack `forms-expo` (React Hook Form + zod, `schema.ts` giống web), lỗi cạnh ô nhập ở form đăng nhập, skill `ui` thêm phần Expo và `references/screens-expo.md`, quy tắc agent `ui.md` và `workflow.md` (en, vi), eval `ui-screen-expo`, README hai bản, CHANGELOG, dòng CI `nest-next-expo-noforms`.

**Khác với thiết kế:**

- `forms: auto` (chưa quyết định) không sinh form, giống `none`.
- Chữ của form nằm trong `pack.json` của `forms-expo`, nên app không có form thì không có khoá thừa.
- Mô tả skill `ui` viết lại: bản sửa đầu làm skill được gọi ít hơn (hụt 5/12 lượt, `main` hụt 2/12); bản đang dùng đạt 12/12.
- Sửa grader `regex` của `ui-screen-translates` và `ui-screen-single-language`: cú pháp `(?i)`, `(?s)` làm grader báo lỗi nên trước giờ không kiểm gì.

**Kiểm thử:**

| Loại | Kết quả |
|---|---|
| CLI | 1.618 test đạt (100%), coverage lines 98,5%, branches 92,9% |
| Plugin và script | 364 test đạt |
| Project có form, auth, Sentry, tiếng Việt | 117/117, lines 100%, branches 98,5%; lint, typecheck, `expo export`, `expo-doctor` 19/19 |
| Project `forms: none` | 97/97, lines 100%, branches 96,9%; không có gói form nào |
| Bundle Android (chưa nén) | Có Sentry: 4.768 kB không form, 5.660 kB có form (thêm khoảng 0,9 MB) |
| Trình duyệt (Expo web, API thật) | Chrome và Playwright ở 320 px: lỗi từng ô khi tạo tài khoản, ô trống, bấm đúp một request, phím Enter, không cuộn ngang |
| Review độc lập | 7 phát hiện, đã sửa cả 7 |

**Eval** (`claude plugin eval`, model mặc định, judge haiku):

| Case | Kết quả (3 lượt) |
|---|---|
| MSK-01 `ui-screen-expo` | 1,00 |
| `ui-screen-translates`, `ui-screen-single-language` | 1,00 và 1,00 ở lượt đo thứ hai với mô tả mới; lượt đầu 1,00 và 0,87 |
| `ui-waits-for-plan-approval` | 1,00 |
| `ui-screen-uses-components` | 0,89 (judge fail 1 lượt) |
| `ui-not-for-backend` | 0,83, bằng `main` |

Judge chỉ đọc câu trả lời cuối, nên tiêu chí về code của `ui-screen-expo` được chuyển sang grader tất định.

**Chưa kiểm:** MUI-20 (chưa thử trên máy Android hay iOS, gồm bàn phím, chuyển focus tới ô lỗi và việc máy cắt chuỗi dán dài hơn 200 ký tự).

**Vận hành:** không thêm biến môi trường hay migration. App mới có thêm `react-hook-form`, `@hookform/resolvers`, `zod` khi `frontend.forms` khác `none`.

