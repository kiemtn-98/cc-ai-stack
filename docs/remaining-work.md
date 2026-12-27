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
| Đã merge vào `main`, chưa phát hành | 6g (UI, form), 6h (nền tảng backend), 6j (lưu file), 6k (P0–P3) |
| Đang làm | Kiểm thử nâng cấp, `adopt`, `add` ([`plan-upgrade-test-gaps.md`](plan-upgrade-test-gaps.md)) |
| 6a auth | Đã merge (PR #122–#127), chưa phát hành |
| 6e metrics, 6f chạy song song | Plan đã duyệt, chưa viết code |
| Pilot A7 | Bản `dev` đã deploy lên server thật (2026-12-16); chưa đóng, xem [`plan-pilot-a7.md`](plan-pilot-a7.md) |
| Chưa từng kiểm trên môi trường thật | AWS, EAS, Windows |

## 2. Bảng ưu tiên

**P1** làm tiếp theo, **P2** làm khi có điều kiện, **P3** không gấp. Số ngày lấy từ plan gốc nếu có, còn lại là ước lượng thô.

| # | Việc | Ưu tiên | Ngày | Cần người | Ghi chú |
|---|---|---|---|---|---|
| — | 6k: chạy eval, thử trên thiết bị | **P1** | chưa ước lượng lại | Duyệt chi phí eval; thử số nhiều trên thiết bị (I18N-22) | [`plan-phase-6k-i18n.md`](plan-phase-6k-i18n.md) |
| — | Phát hành bản tiếp theo | **P1** | 0,25–0,5 | Có (duyệt environment `npm`, 2FA) | Các plan ghi `0.15.0` (6g), `0.16.0` (6h), `0.17.0` (6k) nhưng chưa bản nào ra; cần chốt một hay nhiều bản |
| 4 | Đóng pilot A7 | **P1** | 0,5–1 | Có (server, dữ liệu) | Còn: rollback trên server, diễn tập khôi phục, chuyển phát hiện thành test hoặc việc theo dõi |
| 7 | Chạy thật trên AWS sandbox theo `docs/aws-sandbox-checklist.md` | **P2** | 1–1,5 | Có (tài khoản AWS, ≈ 20 USD) | Chưa kiểm: quyền IAM `CreateDBSnapshot`, `id` của `aws_ecs_service`, `ecs wait`, RAM JVM trên Fargate |
| 8 | Build thử trên EAS cho Expo | **P2** | 0,5 | Có (`EXPO_TOKEN`, thiết bị) | Cần bundle id và `EXPO_PUBLIC_API_URL` thật |
| 11 | 6f — chạy song song (`cc-ai-stack worktree`) | **P3** | 4,5 | Không | Sau 6a vì cùng đụng compose/env |
| 12 | 6e — `cc-ai-stack metrics` | **P3** | 2,5 | Không | Sau A7 để có dữ liệu thật |
| 13 | Tag `v1.0` | **P3** | 0,1 | Có | Điều kiện: #4 đạt đủ tiêu chí |
| 14 | Windows: `core.autocrlf=true`, `.gitattributes`, regex `\/` ở `documentFiles` của `session-start` | **P3** | 1 | Có (máy Windows) | README ghi "chưa hỗ trợ" |

## 3. Việc nhỏ và việc phát sinh

| Việc | Ưu tiên | Ghi chú |
|---|---|---|
| Khai báo "dự án chỉ deploy `dev`" để `update` không đề xuất lại đường `prod` | P2 | Từ pilot: `update` báo xung đột ở `deploy.yml` và runbook mỗi lần. Cần plan riêng |
| `detect` để `data.db: auto` với dự án Java (driver `postgresql`) và Go dùng `gorm.io/driver/postgres` khi không có file compose | P3 | Thấy khi làm [`plan-upgrade-test-gaps.md`](plan-upgrade-test-gaps.md) |
| Sửa eval `dev-bugfix-failing-test-first` (0,40 trên `main` lúc ghi) | P2 | Sandbox eval trên máy chạy không chạy được Bash |
| 6i: thử giao diện và form Expo trên máy thật (MUI-20) | P1 | Code đã xong, xem [`plan-phase-6i-mobile-ui.md`](plan-phase-6i-mobile-ui.md) mục 8 và 9. Nên thử trước khi phát hành 6a |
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

1. Phát hành bản gồm 6a, 6g, 6h, 6j, 6k (đang hoãn để gom thêm tính năng).
2. Đóng pilot A7 (#4) song song, rồi quyết định `v1.0` (#13).
3. #7, #8 khi có tài khoản.

## 5. Việc cần bạn quyết định

1. Gộp 6g, 6h, 6j, 6k thành một bản phát hành hay tách?
2. Có tài khoản AWS sandbox và `EXPO_TOKEN` cho #7, #8 không?
