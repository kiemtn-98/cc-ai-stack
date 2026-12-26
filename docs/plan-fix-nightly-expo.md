# Plan: Sửa `scaffold-e2e` hằng đêm bị đỏ (issue #107)

- **Trạng thái:** Đã duyệt 2026-12-26 (phương án B, 2 PR); đã code xong ở local, chưa push, chưa chạy CI
- **Ngày tạo:** 2026-12-26
- **Nguồn:** issue #107, workflow `scaffold-e2e` từ 2026-12-15 đến 2026-12-25
- **Liên quan:** [`remaining-work.md`](remaining-work.md) #15, [`plan-phase-3c.md`](plan-phase-3c.md) (Expo), commit `8b16fac` (lần trước cùng loại lỗi)
- **Cỡ task:** **S**, 2 PR

## 1. Hiện trạng

Lượt chạy theo lịch xanh lần cuối ngày 2026-12-14, sau đó đỏ 12 lượt liên tiếp. Có ba nguyên nhân khác nhau:

| # | Nguyên nhân | Đêm (UTC) | Job bị ảnh hưởng | Loại |
|---|---|---|---|---|
| N1 | `expo-doctor` báo lệch version | Từ 17/12 | 6 dòng `scaffold` có Expo và `upgrade (add)` | Lặp lại mỗi đêm, phải sửa |
| N2 | `playwright install --with-deps`: `packages.microsoft.com` trả 403 cho `apt` | 15/12, 16/12 | Mỗi đêm một job | Chập chờn, từ bên ngoài |
| N3 | Maven không tải được phần phụ thuộc: 429 khi build image Spring (lượt 22/12 01:22), lỗi `DependencyResolutionException` ở `api#typecheck` (lượt 22/12 23:48) | 22/12 | `spring-next-pg`, `spring-vue-expo-sentry` | Chập chờn, từ bên ngoài |

Đã kiểm log của các job fail ở cả 12 lượt.

### Nguyên nhân gốc của N1

1. `cli/assets/stacks/versions.json` ghim `expo-template-default` `58.0.39`. Template này ghim cứng `react-native-worklets` `0.13.0`.
2. `expo-doctor` lấy version mong đợi trực tiếp từ API của Expo. Sau khi `0.13.3` ra ngày 15/12, API đổi sang `0.13.3`. Repo không đổi gì mà CI vẫn đỏ.
3. Đây là lỗi **tái diễn**: `8b16fac` (2026-12-12) đã nâng pin từ `58.0.38` lên `58.0.39` vì cùng lý do, và chỉ xanh được vài ngày. Chỉ nâng pin thì sẽ đỏ lại ở bản vá Expo sau.
4. Hai lượt 17/12 00:54 và 22/12 23:48 còn lệch thêm `expo`, `expo-router`, `jest-expo`, rồi tự hết ở lượt sau. Cả hai lượt chạy khoảng 4–5 giờ sau khi `expo` ra bản mới (`58.1.4`, `58.1.5`); nhiều khả năng pnpm chưa nhận bản quá mới vì `minimumReleaseAge` (suy luận, chưa tái hiện). Nghĩa là **kể cả khi pin luôn mới nhất, mỗi bản vá Expo vẫn có thể làm CI đỏ một đêm**.

### Ảnh hưởng

- **Dự án người dùng:** nhẹ. Dự án mới vẫn qua lint, typecheck, test và build; chỉ `pnpm --filter mobile run doctor` báo lỗi. `ci.yml` sinh ra không chạy lệnh này.
- **Repo này:** đáng kể. `doctor` chạy trước `test:e2e`, `e2e` và `docker compose up` trong `ci/exercise-project.sh`, nên các bước đó **không được chạy** cho tổ hợp có Expo ở những đêm bị N1. Lỗi khác có thể đang bị che. PR nào đụng `cli/assets/stacks/**` cũng sẽ đỏ, gồm cả 6g.

## 2. Đã thử trong thư mục tạm

Preset `nest-next-expo-pg`, Node 26.13.1, pnpm 12.23.0:

| Thử | Kết quả |
|---|---|
| Template `58.0.39` (hiện tại) | Tái hiện được lỗi: 19/20, `worklets` 0.13.0 so với 0.13.3 |
| Template `58.0.41` (mới nhất) | `doctor` 20/20; `lint`, `typecheck` đạt; test mobile 11/11, coverage 100%; `expo export` đạt |
| Template cũ và `EXPO_DOCTOR_SKIP_DEPENDENCY_VERSION_CHECK=1` | 19/19, exit 0: chỉ bỏ kiểm version, các kiểm khác vẫn chạy |
| Template cũ và `expo install --check` | exit 1, nêu đúng gói lệch |
| Template cũ và `expo install --fix` | Sửa được, `doctor` 20/20 |

Chưa thử: `test:e2e`, `e2e`, container, các tổ hợp Expo khác. Các phần này sẽ do CI của PR kiểm.

## 3. Phương án cho N1

| Phương án | Ưu | Nhược |
|---|---|---|
| A. Chỉ nâng pin | Nhỏ nhất | Đỏ lại ở bản vá Expo sau, có thể ngay cả khi pin mới nhất |
| **B. Nâng pin, và tách kiểm version thành job riêng chỉ chạy hằng đêm (đề xuất)** | PR không đỏ vì Expo ra bản mới; e2e luôn chạy hết; vẫn được báo khi pin cũ | Job đêm vẫn đỏ khi lệch, vẫn phải nâng pin bằng tay |
| C. `scaffold` tự chạy `expo install --fix` | Dự án mới luôn khớp | Kết quả sinh đổi theo ngày, trái cách ghim version của repo; đổi thứ tự `package.json`; `scaffold` phải cài gói |

## 4. Các bước

### PR 1 — `fix/expo-template-pin`: làm CI xanh lại

1. `cli/test/unit/scaffold-expo.test.ts:62`: đổi version mong đợi sang bản mới, chạy để thấy fail.
2. `cli/assets/stacks/versions.json`: `expo-template-default` → `58.0.41`. Kiểm lại bản mới nhất của SDK 58 lúc làm; không lên SDK 59.
3. Cập nhật snapshot nếu có đổi, xem từng khác biệt.
4. `CHANGELOG.md`: mục Unreleased, kèm cách sửa cho dự án đã sinh.

### PR 2 — `ci/expo-version-drift`: không để lỗi này che e2e nữa

1. `ci/exercise-project.sh`: chạy `doctor` với `EXPO_DOCTOR_SKIP_DEPENDENCY_VERSION_CHECK=1`. Cả `scaffold` và `upgrade (add)` đều dùng script này.
2. `scaffold-e2e.yml`: thêm job `expo-versions`, chỉ chạy với `schedule` và `workflow_dispatch`: sinh `nest-next-expo-pg`, cài gói, chạy `expo install --check`. Ghi log ra `scaffold.log` và thêm job vào `needs` của `report`, để issue nêu rõ gói lệch.
3. N2: thử lại `playwright install --with-deps` tối đa 3 lần, có chờ giữa các lần, chỉ trong `ci/exercise-project.sh`. Nếu vẫn 403 thì cân nhắc bỏ nguồn apt của Microsoft trên runner, vì Chromium của Playwright không cần nguồn này.
4. N3: thử lại riêng bước build image (`docker compose build`) tối đa 3 lần trước `docker compose up`. Không thử lại `up` hay test, để không che lỗi thật. Với Spring, thêm một bước tải trước phần phụ thuộc (`mvnw dependency:go-offline`) có thử lại, trước `pnpm lint`.
5. Ghi cách nâng pin Expo vào `docs/releasing.md`: kiểm `expo-template-default@sdk-58` trước mỗi lần phát hành.

## 5. Kiểm thử

| Mã | Case | Cách kiểm |
|---|---|---|
| C-NX-01 | `scaffold` dùng đúng template đã ghim | Unit |
| C-NX-02 | 6 dòng Expo và `upgrade (add)` chạy hết, gồm e2e và container | `scaffold-e2e` trên PR 1 |
| C-NX-03 | Pin cũ: `exercise-project.sh` vẫn qua bước `doctor` | Chạy tay với template `58.0.39` |
| C-NX-04 | Pin cũ: lệnh của `expo-versions` fail và nêu tên gói | Chạy tay như trên |
| C-NX-05 | Lỗi `doctor` không liên quan version vẫn làm CI đỏ | Đột biến: làm hỏng `app.json` |
| C-NX-06 | Hàm thử lại: lỗi 2 lần rồi đạt thì đạt; lỗi mãi thì trả mã lỗi | Chạy tay với lệnh giả |
| C-NX-07 | `expo-versions` không chạy trên PR, và `report` vẫn hoạt động | `actionlint`, xem run của PR, `workflow_dispatch` |

- Round 1: toàn bộ test `cli/`, `typecheck`, `lint`, `validate`, và coverage.
- Round 2–3 (Chrome, Playwright MCP): đề xuất bỏ qua vì không đổi giao diện; e2e Playwright trong CI đã phủ dự án sinh ra.

## 6. Rủi ro và lưu ý vận hành

- E2e của các dòng Expo không chạy ở những đêm bị N1, nên PR 1 có thể lộ lỗi khác. Nếu có, ghi vào plan này rồi sửa riêng.
- Bản mới của Expo có thể ra giữa lúc làm; kiểm lại pin ngay trước khi merge.
- Dự án Expo đã sinh: chạy `npx expo install --fix` trong `apps/mobile`. `update` không ghi đè `package.json` (`cli/src/update/render.ts:33`).
- Không cần biến `.env` hay migration.
- Đóng issue #107 sau khi lượt chạy theo lịch đầu tiên xanh.

## 7. Cần bạn quyết định

1. Duyệt phương án B (2 PR), hay chỉ làm PR 1? Đề xuất: B.
2. Phát hành `0.14.3` ngay sau PR 1, hay gộp vào `0.15.0`? Đề xuất: gộp, vì ảnh hưởng tới người dùng nhẹ và có cách sửa bằng một lệnh.

## 8. Kết quả triển khai

### Đã làm (2026-12-26)

- **PR 1** (`fix/expo-template-pin`): `expo-template-default` → `58.0.41`, sửa unit test (đã thấy fail trước), CHANGELOG. Không snapshot nào đổi.
- **PR 2** (`ci/expo-version-drift`, tách từ nhánh PR 1, merge sau PR 1): `ci/retry.sh`; `ci/exercise-project.sh` bỏ so version trong `doctor` và thử lại phần phụ thuộc Maven, Playwright, build image; job `expo-versions` trong `scaffold-e2e.yml`; ghi chú ở `docs/releasing.md`; test mới `scripts/test/ci.test.mjs`.

### Kiểm thử (local)

- Round 1: `cli/` 1164/1164 (100%), coverage statements 96,96%, branches 92,45%, functions 98,46%, lines 98,38% (coverage chỉ đo `cli/`); hook 328/328; script 30/30 (gồm 5 test mới, fail trước khi sửa); `typecheck`, `lint`, `validate` đạt (`validate` bỏ qua gitleaks vì máy chưa cài).
- `actionlint` 1.7.7: chỉ còn 2 cảnh báo mức info (SC2015) ở bước "Stop containers" có sẵn.
- Round 2–3: không chạy theo plan (không đổi giao diện).

| Case | Kết quả |
|---|---|
| C-NX-01 | Đạt |
| C-NX-02 | **Chưa kiểm**, chờ CI của PR |
| C-NX-03 | Đạt (pin cũ, có cờ bỏ so version: 19/19) |
| C-NX-04 | Đạt (pin cũ: exit 1, nêu gói lệch; pin mới: exit 0) |
| C-NX-05 | Đạt (`app.json` hỏng: `doctor` exit 1) |
| C-NX-06 | Đạt |
| C-NX-07 | Một phần: test và `actionlint` đạt; chưa xem run thật và `workflow_dispatch` |

**Chưa kiểm:** `exercise-project.sh` bản mới chưa chạy trọn lượt, gồm bước `mvnw dependency:go-offline` và thử lại `docker compose build`; CI của PR sẽ chạy.
