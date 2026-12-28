# Plan: nút đổi ngôn ngữ trên mobile và `add i18n`

- **Trạng thái:** Đã triển khai đủ 3 PR ngày 2026-12-28; nút đổi trên mobile chưa thử trên điện thoại
- **Ngày tạo:** 2026-12-28
- **Nguồn:** mục 3 của [`remaining-work.md`](remaining-work.md); mục 9 của plan 6k (`git show cbfa26e:docs/plan-phase-6k-i18n.md`)
- **Cỡ task:** L, 3 PR

## 1. Mục tiêu

1. App Expo hai ngôn ngữ có nút đổi ngay trong app, nhớ lựa chọn sau khi mở lại.
2. `cc-ai-stack add i18n` thêm tiếng Việt vào dự án đã sinh mà không làm mất code của người dùng.

**Ngoài phạm vi:** ngôn ngữ ngoài `vi`, `en`; tự dịch chữ của người dùng; dự án `adopt`; đổi `defaultLocale` của dự án đã có i18n.

## 2. Hiện trạng

- Mọi màn mẫu đã lấy chữ qua `src/i18n`, nên thêm ngôn ngữ không phải sửa màn mẫu.
- Web có chỗ nối `LanguageSwitcher` (bản gốc trả `null`). **Mobile chưa có chỗ nối này.**
- Mobile đọc ngôn ngữ của máy (`useLocales`), không lưu gì.
- `add` hiện chỉ ghi được trường chuỗi vào manifest, và **chưa xử lý việc chuyển hoặc xoá file**. Pack Next.js cần cả hai: chuyển trang vào `app/[locale]/` và xoá `app/layout.tsx`.

## 3. Thiết kế: nút đổi trên mobile

- **Lựa chọn:** Theo máy, Tiếng Việt, English. Mặc định "Theo máy" nên hành vi cũ không đổi.
- **Lưu:** `@react-native-async-storage/async-storage` `2.2.0`, đúng bản Expo SDK 58 chỉ định, chạy cả trên web. Không dùng `expo-secure-store` vì không chạy trên web và đây không phải bí mật.
- **Chỗ nối:** pack gốc thêm `src/i18n/switcher.tsx` trả `null`; `_layout.tsx` gắn vào `headerRight`. Một ngôn ngữ thì không có nút và không cài gói.
- **Lúc mở app:** đọc lựa chọn xong mới vẽ, tránh nháy sai ngôn ngữ. Đọc lỗi thì dùng ngôn ngữ của máy.
- **Trợ năng:** vùng chạm tối thiểu 44 pt, có nhãn và trạng thái đang chọn.

## 4. Thiết kế: `add i18n`

Cú pháp: `add i18n vi`. Ghi `i18n: { locales: [en, vi], defaultLocale: en }`; ngôn ngữ mặc định giữ `en` vì URL và chữ hiện có là tiếng Anh.

| Stack | Việc phải làm | Rủi ro |
|---|---|---|
| React + Vite, Vue + Vite, Expo | Thay `src/i18n`, thêm gói và cấu hình | Thấp |
| Nuxt | Như trên, thêm module trong `nuxt.config.ts` | Trung bình |
| Next.js | Chuyển **mọi** route của người dùng vào `[locale]`, thay layout gốc, thêm `proxy.ts` | Cao |

- **Từ chối** khi: đã có i18n, dự án `adopt`, thiếu chỗ nối `src/i18n`, hoặc đã có thư viện i18n khác.
- **Bản dịch:** khoá của mẫu lấy từ pack. Khoá người dùng tự thêm được chép tiếng Anh sang `vi.json` để dự án vẫn build, và **in danh sách khoá cần dịch**.
- **Chữ viết cứng trong màn của người dùng:** không tự sửa; nhắc trong bước tiếp theo.
- **Next.js:**
  - Chuyển file của người dùng, không ghi bản mẫu đè lên. Giữ tại chỗ `api/`, `global-error.tsx`, CSS và file metadata.
  - `layout.tsx` đã sửa thì đưa bản mới vào `.claude-stack/pending/` và **không** xoá bản cũ.
  - Có route group, parallel route hoặc `middleware.ts`/`proxy.ts` riêng thì từ chối kèm hướng dẫn làm tay.
  - Liệt kê chỗ dùng `next/link` và import tương đối bị lệch sau khi chuyển.
- **`--dry-run`** hiện đủ file chuyển, xoá, thêm. Lệnh vẫn chạy trên nhánh riêng và không commit.

## 5. Các phần

| PR | Nội dung |
|---|---|
| 1 | Nút đổi trên mobile, thử trên Android và iPhone |
| 2 | `add i18n` cho Vite, Nuxt, Expo; mở rộng `add` để ghi trường lồng nhau |
| 3 | `add i18n` cho Next.js; mở rộng `add` để chuyển và xoá file |

## 6. Case

| ID | Case | Lớp |
|---|---|---|
| MS-01 | Chọn ngôn ngữ: chữ đổi ngay, mở lại vẫn giữ | Unit, máy thật |
| MS-02 | "Theo máy": đổi ngôn ngữ máy thì app đổi theo | Unit, máy thật |
| MS-03 | Bộ nhớ hỏng hoặc giá trị lạ: dùng ngôn ngữ máy, không lỗi | Unit |
| MS-04 | Một ngôn ngữ: không nút, không gói mới | Unit, snapshot |
| MS-05 | iOS 26: nút không bị header che, TalkBack và VoiceOver đọc đúng | Máy thật |
| AI-01 | Dự án chưa sửa, từng stack: lint, typecheck, test, build, e2e đạt | `scaffold-e2e` |
| AI-02 | Kết quả của `add i18n` giống dự án sinh từ đầu với cùng manifest | Unit |
| AI-03 | Có khoá riêng trong `en.json`: không mất, có trong danh sách cần dịch | Unit |
| AI-04 | Chạy lần hai; dự án `adopt`; thiếu chỗ nối | Unit |
| AI-05 | Next.js có thêm trang riêng: trang được chuyển, nội dung giữ nguyên, mở được ở `/` và `/vi` | E2E |
| AI-06 | Next.js đã sửa layout: không mất bản sửa, có file chờ ghép | Unit |
| AI-07 | Next.js có route group hoặc proxy riêng: từ chối, không đổi file nào | Unit |
| AI-08 | `--dry-run` không ghi gì; `update` sau `add i18n` không hoàn tác | Unit |

## 7. Rủi ro

- **Mất code khi chuyển route:** yêu cầu cây git sạch, chạy trên nhánh riêng, chuyển chứ không ghi lại.
- **Link cũ:** ngôn ngữ mặc định không có tiền tố nên URL cũ vẫn chạy.
- **Dự án đã sinh không tự có nút mobile:** `apps/mobile/src` là của người dùng; `CHANGELOG` ghi cách thêm tay.

## 8. Cần bạn quyết

1. Làm cả Next.js, hay dừng sau PR 2? Đề xuất: **dừng sau PR 2** nếu chưa có dự án Next.js nào cần, vì PR 3 tốn công và rủi ro nhất.
2. Khoá thiếu bản dịch: chép tiếng Anh, hay để trống cho typecheck báo? Đề xuất: **chép tiếng Anh** kèm danh sách.
3. Thử PR 1 trên điện thoại cần bạn thao tác khoảng 6 case.

## 9. Kết quả PR 1: nút đổi ngôn ngữ trên mobile (2026-12-28)

**Đã làm:** pack `i18n-expo-switch` (chỉ thêm khi có từ 2 ngôn ngữ); `src/i18n/choice.ts` trong `i18n-expo`; chỗ nối `src/i18n/switcher.tsx` trong `ts-expo`.

**Test:** CLI 1943/1943 sau khi cập nhật snapshot; dự án thật sinh từ `nest-next-expo-pg` (vi, en): lint, typecheck, 120/120 test (coverage lines 100%, branches 98,57%), `expo-doctor` 20/20, `expo export` đạt. Lần chạy thật này phát hiện 2 lỗi (hook gọi có điều kiện, `absoluteFillObject` không còn) và đã sửa.

**Chưa thử:** máy thật (MS-01, MS-02, MS-05). Cần bạn thử trên Android và iPhone: đổi ngôn ngữ, mở lại app, "Theo máy", nút trên header ở iOS 26, TalkBack/VoiceOver.

**Lưu ý:** dự án đã sinh không tự có nút này (`apps/mobile/src` là của người dùng), xem `CHANGELOG.md`.

## 10. Kết quả PR 2: `add i18n` cho Vite, Nuxt, Expo (2026-12-28)

**Đã làm:** `add i18n vi` (`cli/src/update/i18n.ts`); từ chối dự án Next.js, `adopt`, thiếu chỗ nối, đã có thư viện dịch; `vi.json` dựng theo đúng khoá trong `en.json` của người dùng; hai dòng mới trong ma trận `scaffold-e2e`.

**Test:** AI-02, AI-03, AI-04, AI-08 (unit). Dự án thật: React, Vue, Nuxt và app Expo đi kèm đều đạt lint, typecheck, test, build sau `add i18n`. E2E trình duyệt (AI-01) chạy trên CI của PR.

**Lưu ý:** chạy `pnpm install` sau khi `add`; khoá được chép tiếng Anh cần dịch tay.

## 11. Kết quả PR 3: `add i18n` cho Next.js (2026-12-28)

**Đã làm:** `cli/src/update/next-routes.ts`; dòng `nest-next-add-i18n` trong `scaffold-e2e`.

**Khác thiết kế ở mục 4:**
- `layout.tsx` đã sửa được **ghép 3 chiều** vào `[locale]/layout.tsx` (có đánh dấu conflict nếu đụng nhau). Để lại layout cũ thì trang nằm ngoài provider và build hỏng.
- Import bị lệch sau khi chuyển được **tự sửa**, kể cả file ngoài `app/`. Chỗ dùng `next/link` chỉ được liệt kê.
- Câu hỏi ở mục 8.1: làm cả PR 3 theo yêu cầu "thực hiện cả 4 plan".

**Test:** AI-05, AI-06, AI-07, AI-08. Dự án Next.js thật có thêm trang riêng và layout đã sửa: lint, typecheck, test, build đạt; `/en/orders` và `/vi/orders` được dựng. E2E trình duyệt chạy trên CI.

**Lưu ý:** xoá `apps/web/.next` nếu typecheck còn thấy đường dẫn cũ. Route group, parallel route, `middleware.ts`/`proxy.ts` riêng: làm tay.
