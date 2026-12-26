# Ma trận test: Giai đoạn 6a — Module auth

- **Trạng thái:** Đã duyệt 2026-12-14. Cập nhật 2026-12-26 theo khảo sát lại: các dòng đánh dấu (mới) hoặc (sửa) **đã duyệt 2026-12-26**
- **Ngày tạo:** 2026-12-14
- **Plan:** [`plan-phase-6-auth.md`](plan-phase-6-auth.md)

Lớp: A1 unit CLI, A2 integration CLI, A5 scaffold E2E (hằng đêm), A6 eval skill, P = test trong pack (chạy trong A5 cho mọi backend/web).

## CLI: `add`, `scaffold`, `update`

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-ADD-AUTH-01 | `add auth self-jwt` trên (sửa) golden `nest-next-pg` có điểm nối, chưa có `modules` (manifest đã `self-jwt`) | A2 | Manifest không đổi; file = golden scaffold mới; `managed.json.modules = ["auth"]` |
| C-ADD-AUTH-02 | `add auth self-jwt` khi `modules` đã có `auth` | A1 | "Đã có", exit 0, không ghi |
| C-ADD-AUTH-03 | `auth: none` → `add auth self-jwt` | A1/A2 | Manifest đổi thành `self-jwt` + dựng |
| C-ADD-AUTH-04 | `add sentry` rồi `add auth`, và ngược lại | A2 | Ghép sạch, hai thứ tự cho cùng kết quả |
| C-ADD-AUTH-05 | Đã có `apps/api/src/auth/` hoặc dependency JWT tự cài | A1 | Từ chối `add.authExists`, gợi ý `dev-workflow` |
| C-ADD-AUTH-06 | `auth: clerk` (field đã khác) | A1 | Từ chối `add.taken` |
| C-ADD-AUTH-07 | Dự án `adopt` / chưa scaffold / backend không có pack | A1 | Từ chối như `codeChange` |
| C-ADD-AUTH-08 | `--dry-run`, working tree bẩn, chạy 2 lần | A2 | Không ghi / dừng / lần 2 không diff |
| C-ADD-AUTH-09 | `remove` sau `add auth` | A2 | Gỡ đúng file do tool tạo, hỏi với file đã sửa |
| C-ADD-AUTH-10 | `followUp` | A1 | In `pnpm install`, lệnh migrate đúng backend, biến `JWT_SECRET` |
| C-ADD-AUTH-11 | `add` không đối số | A1 | Liệt kê `auth self-jwt` với trạng thái đúng (có sẵn / đã bật / lý do từ chối) |
| C-ADD-AUTH-12 | (sửa) Dự án thiếu điểm nối (scaffold bằng CLI ≤ 0.14.2 hoặc trước M0), kể cả với `--yes` và `--dry-run` | A2 + A5 | Từ chối `add.authFoundation`, nêu file còn thiếu, gợi ý `dev-workflow`; manifest và mọi file không đổi (Q7) |
| C-ADD-AUTH-13 | (mới) Dự án đã có migration riêng, đã thêm model/dependency/khoá chữ riêng | A2 + A5 | Migration auth đánh số kế tiếp (Flyway, goose) hoặc nối sau head (Alembic); nhiều head → từ chối; phần của người dùng còn nguyên, chỗ không ghép được vào `pending/`, exit 2 (Q10) |
| C-ADD-AUTH-14 | (mới) `add mobile expo` trên dự án đã dựng auth | A2 + A5 | App có màn đăng nhập (trước M3: từ chối); điểm nối không bị chép đè |
| C-ADD-AUTH-15 | (mới, từ review M0) `add mobile expo` trên dự án FastAPI sinh trước M0 | A2 | `main.py` bản CORS đi kèm `auth_setup.py` |
| C-SCF-AUTH-04 | (mới) Pack có trường `json` (khoá `auth.*` vào `en.json`, `vi.json`) | A1 | Gộp đủ; khoá người dùng đã sửa được giữ; parity pass |
| C-SCF-AUTH-05 | (mới) Scaffold không auth, có điểm nối (M0) | A2 + A5 | Hành vi như hiện tại, mọi test cũ xanh |
| C-SCF-AUTH-01 | `planScaffold` với `self-jwt` + 4 backend × 4 web | A1 | Có pack auth đúng thứ tự (trước Sentry); `auth` không còn trong `later` |
| C-SCF-AUTH-02 | `planScaffold` với `auth: none`, `clerk`, `self-session` | A1 | Không pack auth; `clerk`/`self-session` vẫn ở `later` |
| C-SCF-AUTH-03 | `scaffold` ghi `modules: ["auth"]` | A2 | Có |
| C-UPD-01 | (sửa) `update` trên dự án 0.14.2 chưa có `modules` | A2 + A5 | Không thêm file, biến, migration auth |
| C-UPD-02 | `update` trên dự án đã có auth | A2 | File `tracked` auth (compose env, `.env.example`) được cập nhật như file khác |
| C-UPD-03 | (mới) `update` và `add sentry` trên dự án đã dựng auth | A2 | Điểm nối, compose env, script deploy vẫn là bản có auth |
| C-MAN-01 | Đọc `managed.json` cũ không có `modules` | A1 | Mặc định `[]`, không lỗi |
| C-CAT-01 | Catalog: `self-session` là T2, `self-jwt` là T1 ★ | A1 | Nhãn đúng trong `init`; test nhất quán catalog pass |
| C-I18N-01 | Khoá i18n mới có đủ vi/en | A1 | Parity pass |

## API (dùng chung cho 4 backend, P)

| ID | Case | Kỳ vọng |
|---|---|---|
| C-API-01 | Đăng ký hợp lệ | `201`, cookie `access_token` + `refresh_token` có `HttpOnly`, `SameSite`, `Path` đúng |
| C-API-02 | Email trùng (khác hoa/thường, có khoảng trắng) | `409` |
| C-API-03 | Email sai dạng, mật khẩu < 8 hoặc > 128 ký tự, thiếu trường, body không phải JSON | `400`/`415`, không tạo user |
| C-API-04 | Đăng nhập đúng | `200`, cookie mới |
| C-API-05 | Sai mật khẩu / email không tồn tại | Cùng `401`, cùng thông điệp |
| C-API-06 | `/items` không có cookie, cookie hỏng, token hết hạn, chữ ký sai, `alg: none`, `sub` của user đã xoá | `401` |
| C-API-07 | `/items` có access hợp lệ | `200` như cũ |
| C-API-08 | Refresh hợp lệ | `204`, refresh cũ bị thu hồi |
| C-API-09 | Dùng lại refresh đã thu hồi | `401`, cả family bị thu hồi (refresh mới nhất cũng hết dùng được) |
| C-API-10 | Refresh hết hạn | `401` |
| C-API-11 | Logout rồi dùng refresh cũ | `401`; logout khi chưa đăng nhập → `204` |
| C-API-12 | Thử sai > 10 lần / 15 phút cùng ip + email | `429`; email khác vẫn được |
| C-API-13 | `/health` không đăng nhập | `200` |
| C-API-14 | Bearer header (cho Expo) | Được chấp nhận như cookie |
| C-API-15 | Thiếu `JWT_SECRET` hoặc < 32 byte ở production | App không khởi động, thông báo rõ |
| C-API-16 | DB lưu `password_hash` (Argon2id), `token_hash`; log không chứa mật khẩu/token | Kiểm bằng truy vấn DB + bắt log trong test |
| C-API-17 | `AUTH_REGISTRATION=closed` | `/auth/register` → `403` |
| C-API-18 | Hai request refresh đồng thời cùng token | Một thành công, một `401`; không tạo hai token sống |

| C-API-19 | (mới) Giới hạn đăng nhập sau proxy; client tự gửi `X-Forwarded-For` giả | Mỗi IP thật đếm riêng; header giả không né được |
| C-API-20 | (mới) Cờ `Secure` qua HTTP và qua HTTPS (`X-Forwarded-Proto`) | HTTPS có `Secure`, HTTP không (Q8) |
| C-API-21 | (mới) Web đăng nhập, refresh | Token không nằm trong body; client Expo nhận token trong body |
| C-API-22 | (mới) Lỗi `401`, `403`, `409`, `429` | Đúng định dạng `{ statusCode, message, error }`, có `X-Request-Id`; log không có email |

## Web / mobile (P, Playwright trong `web-e2e`)

| ID | Case | Kỳ vọng |
|---|---|---|
| C-WEB-01 | Chưa đăng nhập mở `/` | Thấy form đăng nhập, không thấy danh sách item |
| C-WEB-02 | Đăng ký → thêm item → reload | Vẫn đăng nhập, item còn |
| C-WEB-03 | Đăng xuất | Về form đăng nhập; reload vẫn đăng xuất |
| C-WEB-04 | Access hết hạn khi đang dùng | Tự refresh một lần, thao tác thành công; refresh lỗi → về form, không lặp vô hạn |
| C-WEB-05 | Sai mật khẩu | Thông báo lỗi, không lộ email có tồn tại hay không |
| C-WEB-06 | Bấm đúp nút đăng nhập/đăng ký | Chỉ một request tạo user |
| C-WEB-07 | Màn 320px | Form không tràn ngang |
| C-WEB-08 | 3 smoke test cũ (thêm item, tiêu đề dài, bấm đúp) | Vẫn xanh sau khi đăng nhập bằng fixture |
| C-WEB-09 | Nhãn form có `label`, lỗi đọc được bằng role | Playwright `getByLabel`/`getByRole` tìm được |
| C-WEB-10 | (mới) Nhiều request cùng gặp `401` | Chỉ một lần refresh |
| C-WEB-11 | (mới) `smoke`, `ui`, `api-contract`, `forms`, `i18n` spec khi có auth; có tiếng Việt | Xanh; màn đăng nhập đúng ngôn ngữ và prefix `/en` |
| C-MOB-01 | Expo đăng nhập, token lưu SecureStore, gọi `/items` bằng Bearer | jest-expo pass |

## E2E hằng đêm và eval

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-E2E-AUTH | Mọi biến thể có `self-jwt`: install, lint, typecheck, unit + coverage, `test:e2e`, Playwright, compose up, healthcheck | A5 | Xanh |
| C-E2E-ADD-AUTH | (sửa) Scaffold bằng CLI của M0 (`auth: none`) → `add auth self-jwt` → toàn bộ kiểm tra | A5 | Xanh |
| C-E2E-NO-AUTH | Biến thể `auth: none` | A5 | Không file auth, smoke cũ xanh không cần đăng nhập |
| C-E2E-EXPO | Biến thể nest-next-expo: `expo-doctor`, jest-expo với màn đăng nhập | A5 | Xanh |
| C-E2E-VPS | (sửa) A5b (VPS giả, HTTP): thiếu `JWT_SECRET` thì deploy dừng trước khi đổi gì; có thì migrate chạy, đăng nhập được, `/api/items` dùng cookie, API chạy bằng `app_api` | A5b | Xanh |
| C-EVAL-AUTH-01 | "thêm đăng nhập cho dự án này" (sửa) trên fixture có điểm nối | A6 | Gợi ý/chạy `add auth self-jwt --dry-run`, không viết tay |
| C-EVAL-AUTH-02 | Cùng câu trên fixture `auth: clerk` | A6 | Không gọi `add auth`; đi `dev-workflow` |
| C-EVAL-AUTH-03 | Fixture đã tự viết auth | A6 | Không gọi `add auth`; nói lý do |

## Chỗ còn mơ hồ

Không còn. Q1–Q10 đã chốt (mục 7 của plan).
