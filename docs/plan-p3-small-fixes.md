# Plan: các việc P3 không cần máy hay tài khoản bên ngoài

- **Trạng thái:** Đã triển khai 2026-12-28 trên nhánh `fix/small-follow-ups-detect-statusline`
- **Ngày tạo:** 2026-12-28
- **Nguồn:** mục 3 của [`remaining-work.md`](remaining-work.md)
- **Cỡ task:** M (nhiều phần nhỏ, độc lập)

## 1. Phạm vi

| # | Việc | Cách làm |
|---|---|---|
| A | `detect` chưa đọc Gradle version catalog | Khi đọc file build Gradle, nối thêm toạ độ của những alias `libs.*` mà file đó dùng, lấy từ `gradle/libs.versions.toml` gần nhất. Chỉ tính mục được dùng, gán đúng package dùng nó |
| B | Status line coi lệnh người dùng tự viết (bọc script của tool) là của tool | `isOurs` chỉ nhận đúng hai dạng lệnh tool tự ghi |
| C | Status line hiện nhánh `.invalid` ở repo reftable | `readBranch` trả chuỗi rỗng. Không đọc định dạng reftable, không gọi `git` (script không chạy tiến trình con) |
| D | CA-11: Spring chưa có ngưỡng coverage `BRANCH` | Đo trên JDK 25 (container), rồi thêm limit trong `pom.xml` |
| E | `rm -sf db-test` chỉ kiểm trên Compose v2.3.3 | Chạy trên Compose mới trong `docker:dind`, không đụng container và volume của máy |

**Để lại, cần plan riêng:** hook chặn xoá volume cho Cursor và Codex (máy này không cài hai công cụ đó nên không kiểm được), `add i18n` và nút đổi ngôn ngữ mobile, pack storage và realtime.

## 2. Case

| ID | Case | Kỳ vọng |
|---|---|---|
| GC-01 | Thư viện khai trong catalog (`module`, `group`/`name`, chuỗi), file build dùng `libs.x` | Nhận đúng DB, framework, ORM |
| GC-02 | Plugin `alias(libs.plugins.x)` và `bundles` | Được tính |
| GC-03 | Mục có trong catalog nhưng không file build nào dùng | Không được tính |
| GC-04 | Module con, catalog ở gốc | Gán cho module con |
| GC-05 | Không có catalog, hoặc catalog hỏng | Kết quả như trước, không lỗi |
| SL-01 | Lệnh bọc script của tool, `install` không `--force` | Từ chối, không ghi đè |
| SL-02 | Lệnh bọc, `uninstall` | Báo không phải của tool, giữ nguyên |
| SL-03 | Lệnh tool tự ghi (sh và Windows) | Vẫn được nhận |
| RT-01 | `HEAD` là `ref: refs/heads/.invalid` | Không hiện nhánh |
| CA-11 | Branch coverage dưới ngưỡng | `jacoco:check` fail |
| TC-07 | `db` và `db-test` cùng chạy, `rm -sf db-test` | `db-test` bị gỡ, `db` còn chạy, volume và dữ liệu còn nguyên |

## 3. Rủi ro

- B: người đã tự sửa lệnh status line (thêm biến môi trường, pipe) sẽ bị coi là lệnh riêng, `install` cần `--force`. Đây là hướng an toàn.
- D: đổi ngưỡng ảnh hưởng dự án mới sinh và dự án chạy `update`. Ngưỡng đặt theo số đo, thấp hơn số đo.

## 4. Kết quả

| Việc | Kết quả |
|---|---|
| A | Xong: `cli/src/detect/gradle.ts`, GC-01..GC-05 |
| B | Xong: `isOurs` khớp đúng hai dạng lệnh, SL-01..SL-03 |
| C | Xong: `readBranch` trong `plugins/cc/hooks/scripts/lib/project.mjs`, RT-01 |
| D | Xong: limit `BRANCH` dùng chung `jacoco.minimum`. Đo trên JDK 25 ở 4 biến thể (mặc định, Sentry, không đăng nhập, cả hai): branch 91,3–91,9%, line 97,6–99,0%. CA-11: với `-Djacoco.minimum=0.95` build fail `branches covered ratio is 0.91` |
| E | Đạt trên Compose v5.8.1 (trong `docker:dind`): `db-test` bị gỡ hẳn ngay lần đầu, `db` còn chạy, volume và dữ liệu còn nguyên. Lỗi phải gỡ hai lần chỉ thấy ở v2.3.3. Không đổi code |

**Test:** CLI 1883/1883 (100%); coverage statements 96,92%, branches 92,04%, functions 98,77%, lines 98,28%. Test của plugin 329/329 và của `scripts/` 46/46. Lint và `release-check --offline` đạt. Test mới của A, B, C, D fail trước khi sửa (trừ GC-05, là case giữ nguyên hành vi).

**Không làm round 2 và 3 (trình duyệt):** không có thay đổi giao diện web.

**Chưa kiểm:** `detect` chỉ đọc catalog tên mặc định `libs` ở `gradle/libs.versions.toml`; catalog đổi tên bằng `settings.gradle` không được đọc. Dòng `BRANCH` mới chưa chạy trên CI (sẽ chạy khi mở PR).

## 5. Lưu ý khi phát hành

- Mục `CHANGELOG` nằm ở `Unreleased`. Nên phát hành `1.0.1` **trước** khi merge nhánh này, nếu không `1.0.1` sẽ mang theo cả các thay đổi này mà ghi chú không nói.
- Plugin `cc` đổi một dòng (`readBranch`); người dùng plugin chỉ nhận khi tăng version plugin ở bản kế tiếp.
- Dự án Spring chạy `update` sẽ có thêm ngưỡng `BRANCH`: dự án có branch coverage thấp hơn ngưỡng sẽ fail `test`.
- Không có biến `.env` hay migration mới.
