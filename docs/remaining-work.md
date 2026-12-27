# Việc còn lại và độ ưu tiên

- **Trạng thái:** Danh sách việc chưa xong, chờ người dùng chọn
- **Ngày tạo:** 2026-12-14. **Dọn lần cuối:** 2026-12-27 (xoá các việc đã xong)
- **Nguồn:** `docs/plan-*.md`, `CHANGELOG.md` (mục Unreleased), `git log`, npm
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md)

Số của từng việc giữ nguyên vì các plan khác còn tham chiếu. Đã xoá vì đã xong: #1, #2, #3, #5, #6, #9, #10, #15 và nhật ký thực hiện (xem lại bằng `git log -p docs/remaining-work.md`).

## 1. Hiện trạng

| Hạng mục | Trạng thái |
|---|---|
| Bản trên npm | `0.14.2` (CLI và plugin `cc`, phát hành 2026-12-15) |
| Đã merge vào `main`, chưa phát hành | 6a (auth, PR #122–#127), 6f (chạy song song, PR #132, #133), 6g (UI, form), 6h (nền tảng backend), 6i (UI và form mobile, PR #130, #131), 6j (lưu file), 6k (P0–P3), kiểm thử nâng cấp (PR #128) |
| Phát hành | **Đang hoãn** theo quyết định ngày 2026-12-26: gom thêm tính năng rồi ra một bản đầy đủ |
| Đã code, chưa merge | Khai báo môi trường deploy từ GitHub và `update.keep`, nhánh `feat/pipeline-envs` ([`plan-dev-only-deploy.md`](plan-dev-only-deploy.md) mục 11) |
| CI hằng đêm | Lần chạy theo lịch gần nhất (2026-12-26) fail ở `nest-nuxt-i18n`, một test đăng nhập trên trình duyệt. Sau đó đã merge PR #129 (sửa test chập chờn); cần xem lần chạy theo lịch kế tiếp |
| 6e metrics | Plan đã duyệt, chưa viết code |
| Pilot A7 | Bản `dev` đã deploy lên server thật (2026-12-16); chưa đóng, xem [`plan-pilot-a7.md`](plan-pilot-a7.md) |
| Chưa từng kiểm trên môi trường thật | AWS, EAS, Windows |

## 2. Bảng ưu tiên

**P1** làm tiếp theo, **P2** làm khi có điều kiện, **P3** không gấp. Số ngày lấy từ plan gốc nếu có, còn lại là ước lượng thô.

| # | Việc | Ưu tiên | Ngày | Cần người | Ghi chú |
|---|---|---|---|---|---|
| — | 6k: chạy eval, thử trên thiết bị | **P1** | chưa ước lượng lại | Duyệt chi phí eval; thử số nhiều trên thiết bị (I18N-22) | [`plan-phase-6k-i18n.md`](plan-phase-6k-i18n.md) |
| — | Phát hành bản tiếp theo | **Hoãn** | 0,25–0,5 | Có (duyệt environment `npm`, 2FA) | Một bản chung cho mọi phần đã merge, khi bạn thấy đủ tính năng. Số `0.15.0`–`0.17.0` trong các plan chỉ còn là dự kiến cũ |
| 4 | Đóng pilot A7 | **P1** | 0,5–1 | Có (server, dữ liệu) | Còn: rollback trên server, diễn tập khôi phục, chuyển phát hiện thành test hoặc việc theo dõi |
| 7 | Chạy thật trên AWS sandbox theo `docs/aws-sandbox-checklist.md` | **P2** | 1–1,5 | Có (tài khoản AWS, ≈ 20 USD) | Chưa kiểm: quyền IAM `CreateDBSnapshot`, `id` của `aws_ecs_service`, `ecs wait`, RAM JVM trên Fargate |
| 8 | Build thử trên EAS cho Expo | **P2** | 0,5 | Có (`EXPO_TOKEN`, thiết bị) | Cần bundle id và `EXPO_PUBLIC_API_URL` thật |
| 12 | 6e — `cc-ai-stack metrics` | **P3** | 2,5 | Không | Sau A7 để có dữ liệu thật |
| 13 | Tag `v1.0` | **P3** | 0,1 | Có | Điều kiện: #4 đạt đủ tiêu chí |
| 14 | Windows: `core.autocrlf=true`, `.gitattributes`, regex `\/` ở `documentFiles` của `session-start` | **P3** | 1 | Có (máy Windows) | README ghi "chưa hỗ trợ" |

## 3. Việc nhỏ và việc phát sinh

| Việc | Ưu tiên | Ghi chú |
|---|---|---|
| Khai báo môi trường nào deploy từ GitHub, và file nào dự án tự giữ khi `update` | P2 | Từ pilot. Đã code và chạy eval trên nhánh `feat/pipeline-envs`, chờ merge PR: [`plan-dev-only-deploy.md`](plan-dev-only-deploy.md) mục 11. Đo lại: chỉ xung đột khi bản mới sửa đúng đoạn dự án đã sửa, không phải mỗi lần |
| Pilot: đổi `data.storage: local` thành `local-volume` trong manifest | P2 | Người dùng làm ở repo pilot, cùng lúc lên bản phát hành tới. Giá trị `local` không hợp lệ nên `update` dừng ngay |
| `detect` để `data.db: auto` với dự án Java (driver `postgresql`) và Go dùng `gorm.io/driver/postgres` khi không có file compose | P3 | Thấy khi làm [`plan-upgrade-test-gaps.md`](plan-upgrade-test-gaps.md) |
| Sửa eval `dev-bugfix-failing-test-first` (0,40 trên `main` lúc ghi) | P2 | Sandbox eval trên máy chạy không chạy được Bash |
| 6i: thử giao diện và form Expo trên máy thật (MUI-20) | P1 | Code đã xong, xem [`plan-phase-6i-mobile-ui.md`](plan-phase-6i-mobile-ui.md) mục 8 và 9. Nên thử trước khi phát hành, gộp với I18N-22 trong một lần cầm thiết bị |
| Viền ô nhập của web chỉ đạt 1,48:1 (cần 3:1) | P3 | Biến `--input` trong `theme.css`; thấy khi làm 6i |
| Phát hiện từ pilot chưa sửa ở tool (F-03) | P2 | [`plan-pilot-a7.md`](plan-pilot-a7.md) mục 8 |
| AWS: API và migration dùng chung tài khoản chủ của RDS | P2 | [`plan-db-runtime-role.md`](plan-db-runtime-role.md) mục 1 |
| Spring: đo coverage branch trên JDK 25 rồi thêm limit `BRANCH` | P3 | [`plan-ci-artifact-coverage.md`](plan-ci-artifact-coverage.md) mục 8 |
| Hook chặn xoá volume cho Cursor và Codex | P3 | Hiện chỉ Claude Code có hook |
| Pack storage (upload, volume hoặc bucket, sao lưu file) | P3 | Sau auth. Xem [`plan-phase-6j-file-storage.md`](plan-phase-6j-file-storage.md) mục 8 |
| Pack realtime, bắt đầu bằng SSE | P3 | Sau auth. Cần plan riêng |
| Đánh giá `.devin/rules/` (Windsurf đổi tên) và Antigravity CLI | P3 | [`plan-phase-6d-other-agents.md`](plan-phase-6d-other-agents.md) |
| Kiểm `rm -sf db-test` trên Compose mới hơn | P3 | Trên v2.3.3 lần đầu chỉ dừng container |
| Status line: lệnh tự viết bọc script của tool bị coi là của tool; repo reftable hiện nhánh `.invalid` | P3 | |

## 4. Thứ tự đề xuất

1. Merge PR của [`plan-dev-only-deploy.md`](plan-dev-only-deploy.md).
2. Khi có server: đóng pilot A7 (#4), rồi quyết định `v1.0` (#13).
3. Khi có điện thoại: thử MUI-20 và I18N-22 cùng lúc.
4. #7, #8 khi có tài khoản.
5. Phát hành một bản chung khi bạn thấy đủ tính năng.

## 5. Việc cần bạn quyết định

1. Duyệt chi phí chạy eval của 6k?
2. Có tài khoản AWS sandbox và `EXPO_TOKEN` cho #7, #8 không?
