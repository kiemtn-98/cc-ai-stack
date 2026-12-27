# Plan: CI không tải artifact lên (F-05) và coverage đo đủ hơn (F-04)

- **Trạng thái:** Đã duyệt theo đề xuất và triển khai 2026-12-26 trên branch `fix/ci-artifact-coverage`, đã review độc lập; PR #120. Đã merge, chưa phát hành
- **Ngày tạo:** 2026-12-26
- **Nguồn:** phát hiện F-04, F-05 ở [`plan-pilot-a7.md`](plan-pilot-a7.md) mục 8
- **Cỡ task:** **S–M**, một PR. Chỉ đổi file sinh ra cho dự án, không đổi schema hay lệnh của CLI
- **Phụ thuộc:** làm trên branch mới từ `main` sau khi PR #119 merge (cùng đụng `jest.config.js` của Expo và snapshot)

## 1. Mục tiêu

1. CI của dự án sinh ra không dùng quota artifact, mà khi e2e fail vẫn xem được trang lúc lỗi.
2. Ngưỡng coverage có thêm `branches` và `functions`. Web và mobile đo cả phần code người dùng viết thêm, không chỉ màn mẫu `src/items`.

**Ngoài phạm vi:** workflow của chính repo này (`scaffold-e2e.yml`, `release.yml`), các phát hiện F-02 và F-03, sửa coverage cho dự án đã sinh.

## 2. Hiện trạng (đọc code và đo 2026-12-26)

### F-05

- Chỉ có một chỗ tải lên: bước cuối job `test` trong `cli/assets/stacks/ci-github/overlay/_github/workflows/ci.yml`, chạy khi job fail, không đặt `retention-days`.
- Bước này gần như không có ích. `playwright.config.ts` không đặt `reporter` hay `trace`, nên **không bao giờ có `playwright-report`**. Đã chạy thử một test fail với `CI=1`: chỉ sinh `test-results/.last-run.json` và `error-context.md`. Thông báo lỗi đã có sẵn trong log.
- `ci.yml` thuộc nhóm `tracked` (`ownership.json`), nên dự án cũ nhận thay đổi qua `cc-ai-stack update`. Dự án đã sửa đúng đoạn này có thể thấy xung đột.

### F-04

| Phần | Chỉ số có ngưỡng | Phạm vi đo |
|---|---|---|
| Web (3 file `vitest.config.mts`: `web-common`, `web-common-vue`, `i18n-nextjs`) | lines, statements | `src/items/**`, `src/lib/api.ts` |
| Mobile (`ts-expo/jest.config.js`) | lines, statements | `src/items/**`, `src/config.ts` |
| NestJS (`jest.config.js`) | lines, statements | cả `src`, trừ phần nối dây |
| Spring (`pom.xml`) | lines | cả app |
| FastAPI (`pyproject.toml`) | tổng, đã gồm branch (`branch = true`) | cả `src/app` |
| Go (`coverage.sh`) | statements | cả app, trừ `main.go` |

Hậu quả: thêm một màn ở `src/orders` mà không viết test thì `pnpm test` vẫn xanh.

**Số đo trên dự án sinh thật** (%, "đủ" = có Sentry và hai ngôn ngữ; mobile đo cùng dự án Next.js):

| Dự án | Phạm vi thử | Statements | Branches | Functions | Lines |
|---|---|---|---|---|---|
| Next.js / đủ | cả `src`, trừ nhóm A | 91,0 / 90,4 | 95,5 / 90,5 | 83,7 / 93,8 | 92,5 / 89,8 |
| React / đủ | như trên | 95,3 / 91,3 | 95,5 / 97,2 | 92,7 / 91,2 | 97,7 / 91,2 |
| Vue / đủ | trừ nhóm A và B | 91,5 / 90,3 | 92,0 / 94,4 | 88,7 / 86,7 | 99,2 / 95,0 |
| Nuxt / đủ | trừ nhóm A và B, chỉ `src` | 91,5 / 93,4 | 92,0 / 95,3 | 88,7 / 90,2 | 99,2 / 100 |
| Expo / đủ | cả `src`, không trừ gì | 93,6 / 98,6 | 91,2 / 100 | 90,5 / 96,3 | 97,4 / 98,3 |
| NestJS / đủ | như hiện nay | 97,6 / 98,9 | 87,0 / 86,8 | 96,9 / 100 | 97,8 / 98,7 |

- **Nhóm A:** `src/components/ui/**`, khung trang (`app-shell.tsx`, `AppShell.vue`), file khởi động (`main.ts`, `main.tsx`, `App.vue`), `layout`, `page`, `not-found` của Next.js.
- **Nhóm B:** `observability.ts`, `server-observability.ts`, `report-error.ts`, `src/i18n/head.ts`, `src/i18n/start.ts`.
- Nếu đo cả `src` và `app` mà không trừ gì, Next.js chỉ đạt 65–78% tuỳ chỉ số, dưới ngưỡng 80 ngay khi vừa sinh.
- **Chưa đo:** Spring (cần JDK 25), Go và FastAPI (máy không có toolchain).

## 3. Thiết kế

### 3.1 F-05

Thay bước `upload-artifact` bằng một bước in nội dung vào log:

```yaml
      # The page as it was when a browser test failed. Printed, so that it does not use the artifact quota.
      - name: Show the failed pages
        if: failure()
        run: find apps/web/test-results -name error-context.md -exec cat {} + 2>/dev/null || true
```

Không thêm trace hay ảnh chụp: chúng chỉ xem được khi tải artifact về. Mức lộ thông tin không tăng: nội dung này trước đây nằm trong artifact của cùng lượt chạy.

### 3.2 F-04: phạm vi đo

- **Web:** đo `src/**`, trừ nhóm A và B. Trong `src/i18n` chỉ trừ thêm file nối với framework (`link.ts`, `request.ts`, `routing.ts` của Next.js). Comment trong file nói rõ vì sao trừ.
- **Nuxt:** không đo `app/**`. Next.js: không đo `page.tsx`. Đây là chỗ nối dây, e2e kiểm. Hệ quả: logic viết thẳng trong trang sẽ không được tính, nên quy tắc `ui.md` thêm một câu: logic của màn đặt trong `src/<tính năng>`.
- **Mobile:** đo `src/**`, trừ `src/app/**`.
- **Backend:** giữ phạm vi hiện nay.

### 3.3 F-04: ngưỡng

| Chỉ số | Ngưỡng |
|---|---|
| lines, statements | `workflow.coverage` (như hiện nay) |
| branches, functions | số nhỏ hơn giữa `workflow.coverage` và 80 |

Lý do chặn ở 80: NestJS mẫu đạt 87% branches. Nếu dùng chung một số thì người chọn 90 có dự án đỏ ngay khi vừa sinh, trong khi hiện nay vẫn xanh.

- Placeholder mới `__COVERAGE_BRANCHES__` trong `cli/src/scaffold/templates.ts` (tên không có chữ số).
- Áp dụng cho Vitest, Jest (web, mobile, NestJS). Spring thêm `<limit>` với counter `BRANCH` **chỉ khi** số đo trên CI đạt từ 85% trở lên; nếu không thì viết thêm test mẫu trước.
- FastAPI giữ nguyên vì đã tính branch. Go giữ nguyên vì công cụ chuẩn chỉ đo statements; ghi rõ trong comment của `coverage.sh`.

### 3.4 Dự án đã sinh

`vitest.config.mts`, `jest.config.js`, `pom.xml` thuộc về người dùng sau khi sinh, `update` không đụng vào. Vì vậy không dự án nào đột ngột đỏ. CHANGELOG ghi đoạn cấu hình để ai muốn thì chép tay.

## 4. Các bước

1. Viết test ở mục 5, thấy fail đúng lý do.
2. F-05: sửa `ci.yml`.
3. F-04: placeholder, ba `vitest.config.mts`, hai `jest.config.js`, `pom.xml`.
4. Sinh lại 8 dự án web (4 framework, bản trơn và bản đủ) cùng Expo; bổ sung test mẫu nếu chỉ số nào dưới 90 (lines, statements) hoặc 85 (branches, functions).
5. Cập nhật `ui.md` (en, vi), snapshot, CHANGELOG, `plan-pilot-a7.md` mục 8, `remaining-work.md`.
6. Review độc lập, rồi mở PR khi bạn yêu cầu.

## 5. Ma trận test

| ID | Case | Kiểm bằng | Mức |
|---|---|---|---|
| CA-01 | `ci.yml` sinh ra ở cả bốn backend không có `upload-artifact`, YAML hợp lệ | Unit | P0 |
| CA-02 | Bước in lỗi chạy khi fail; không có `test-results` thì không tự gây lỗi | Unit và chạy lệnh thật | P1 |
| CA-03 | `update` từ bản cũ: `ci.yml` chưa sửa được thay; đã sửa thì báo xung đột, không ghi đè | Unit | P0 |
| CA-04 | Coverage 80 → bốn ngưỡng đều 80 | Unit | P0 |
| CA-05 | Coverage 90 → lines, statements 90; branches, functions 80 | Unit | P0 |
| CA-06 | Coverage 0 và 60 → bốn ngưỡng đều bằng số đó | Unit | P1 |
| CA-07 | Ba `vitest.config.mts` có cùng phạm vi đo; không còn placeholder nào sót | Unit | P0 |
| CA-08 | Thêm `src/orders/x.ts` nhiều nhánh, không có test → `pnpm test` fail | Dự án thật (React, Vue, Expo) | P0 |
| CA-09 | Mọi dự án vừa sinh đều qua ngưỡng 80 | CI `scaffold-e2e` | P0 |
| CA-10 | Dự án vừa sinh với coverage 90 vẫn qua | Dự án thật, 4 web và Expo | P1 |
| CA-11 | Spring: branch dưới ngưỡng thì `jacoco:check` fail | CI, nếu thêm limit | P1 |

## 6. Rủi ro

| Rủi ro | Cách giảm |
|---|---|
| Dự án mới khó đạt ngưỡng hơn khi thêm màn | Đúng mục tiêu; người dùng đổi `workflow.coverage` lúc `init` hoặc sửa file cấu hình |
| Pack thêm sau này (auth) có file nối dây làm tụt số | CA-09 bắt được trên CI |
| `add sentry`, `add mobile expo` đưa thêm code vào dự án cũ | Cấu hình đo của phần có sẵn giữ nguyên; app mobile mới dùng ngưỡng mới, đã đo ở mục 2 |

## 7. Việc cần bạn quyết định

1. **F-05:** bỏ hẳn artifact và in lỗi ra log (đề xuất), hay giữ artifact với `retention-days: 1`?
2. **F-04:** chặn ngưỡng branches và functions ở 80 (đề xuất), hay dùng đúng `workflow.coverage` cho cả bốn chỉ số?

## 8. Kết quả

### Việc đã làm

- `ci.yml`: thay bước `upload-artifact` bằng bước in `error-context.md`.
- Ba `vitest.config.mts` và `jest.config.js` của Expo: đo cả `src` theo mục 3.2; thêm ngưỡng branches, functions (`__COVERAGE_BRANCHES__`) cho web, mobile, NestJS.
- `ui.md` (en, vi), comment ở `coverage.sh` của Go, CHANGELOG, snapshot.
- So với plan: nhóm loại trừ của web thêm `src/instrumentation*.ts` (file khởi động của Next.js).
- CA-03: khi không tìm lại được bản cũ, `update` giữ nguyên file và chỉ báo (exit 0); khi tìm được thì báo xung đột (exit 2).

### Test

- Unit: 1444/1444 pass (100%). Coverage CLI: statements 97,02, branches 92,93, functions 98,51, lines 98,46.
- 8 dự án web sinh thật (hai trong đó kèm Expo): lint, typecheck, `pnpm test` đều pass (CA-09 trên máy; chưa chạy trên CI).
- CA-08: thêm `src/orders/x.ts` không có test thì React, Vue, Nuxt, Expo đều fail.
- CA-10: đối chiếu số đo, thấp nhất statements 90,3, lines 91,6, branches 86,8, functions 86,7, đủ cho ngưỡng 90/80.
- Claude in Chrome và Playwright MCP: không chạy, thay đổi không đụng giao diện.

### Còn mở

- **Spring:** chưa thêm limit `BRANCH` (CA-11) vì máy chỉ có JDK 17, chưa đo được. Đo trên JDK 25 rồi mới quyết.
- Bước in lỗi chưa chạy trên GitHub Actions thật.

### Vận hành

- Không có biến môi trường, migration hay dependency mới.
- Dự án cũ nhận `ci.yml` mới qua `cc-ai-stack update`; cấu hình coverage thì chép tay nếu muốn (CHANGELOG).

### Sửa CI đỏ của PR #120 (2026-12-26)

Job `scaffold (nest-nuxt-i18n)`:

- **Coverage:** `LanguageSwitcher.vue` của Nuxt bị loại khỏi số đo vì vitest không resolve được `#i18n` (do mục "đo toàn bộ `src`" của PR này làm lộ ra). Bỏ dòng import (Nuxt tự import `useSwitchLocalePath`) và thêm `src/i18n/switcher.test.ts`.
- **Test trình duyệt I18N-09:** reload trước khi URL đổi (`<html lang>` đổi sớm hơn). Spec của Nuxt và Next.js chờ URL rồi mới reload. Lỗi ở test, không ở sản phẩm.

Kiểm trên project `nest-nuxt-pg` (vi, en) sinh ra ở máy, bản production: trước khi sửa I18N-09 fail; sau khi sửa e2e 28 pass, 1 skip (case một ngôn ngữ); lặp `i18n.spec.ts` 30 lần 240 pass, 0 fail. Unit của web 50/50, coverage dòng 100%, câu lệnh 93,52%, nhánh 95,45%, hàm 90,56%. CLI 1444/1444.
