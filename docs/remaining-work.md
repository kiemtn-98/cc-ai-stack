# Việc còn lại và độ ưu tiên

- **Trạng thái:** Danh sách việc chưa xong, chờ người dùng chọn
- **Ngày tạo:** 2026-12-14. **Rà toàn bộ plan và viết lại:** 2026-12-27. **Cập nhật:** 2026-12-28 (phát hành `1.0.0`, thử Expo trên Android và iPhone, xong 4 việc nhỏ P3 theo [`plan-p3-small-fixes.md`](plan-p3-small-fixes.md))
- **Plan còn mở:** [`plan-vps-prod-trial.md`](plan-vps-prod-trial.md) (chờ duyệt), [`plan-phase-6e-metrics.md`](plan-phase-6e-metrics.md) (đã duyệt, chưa code); chờ duyệt từ 2026-12-28: [`plan-agent-guard-hooks.md`](plan-agent-guard-hooks.md), [`plan-i18n-add-and-mobile-switch.md`](plan-i18n-add-and-mobile-switch.md), [`plan-storage-pack.md`](plan-storage-pack.md), [`plan-realtime-sse-pack.md`](plan-realtime-sse-pack.md). Plan tổng: [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md)

Plan đã triển khai xong được xoá khỏi repo ngày 2026-12-27, vẫn còn trong git: `git show cbfa26e:docs/<tên file>`. Việc chưa kiểm trên môi trường thật của các plan đó được ghi ở dưới.

## 1. Hiện trạng

| Hạng mục | Trạng thái |
|---|---|
| Bản trên npm | CLI `1.0.0` (2026-12-28), plugin `cc` `0.15.0`. `1.0.1` chờ phát hành: tiêu đề che màn hình trên iOS 26 |
| Mức độ | Phát hành `1.0.0` theo quyết định của người dùng (2026-12-28), trước khi thử `prod` trên VPS riêng; phần chưa chạy thật được ghi trong README và `CHANGELOG` |
| Nội dung `0.15.0` | Đăng nhập `self-jwt`, chạy song song, UI và form web/mobile, nền tảng backend, đa ngôn ngữ, khảo sát lưu file, tài khoản database riêng cho API (VPS, AWS), backup mã hoá hằng ngày, `pipelineEnvs`, `update.keep` |
| CI hằng đêm | Chạy tay trên `main` sau PR #147 ngày 2026-12-28: 55 job đạt, 1 job bỏ qua. Lịch hằng đêm chưa có lượt xanh từ 2026-12-14; theo dõi 3 đêm (mục 3) |
| Pilot A7 | Đóng ngày 2026-12-28, đạt 8/8 tiêu chí trên `dev`; `prod` và server riêng chưa chạy thật ([chi tiết](plan-pilot-a7.md)) |
| Chưa từng kiểm trên môi trường thật | AWS, EAS, bản build của app Expo, Windows |

## 2. Bảng ưu tiên

**P1** làm tiếp theo, **P2** làm khi có điều kiện, **P3** không gấp. Số của từng việc giữ từ bản trước.

| # | Việc | Ưu tiên | Ngày | Cần người |
|---|---|---|---|---|
| — | Thử bản build của app Expo; màn lỗi và liên kết sâu trên thiết bị. Đã thử bằng Expo Go ngày 2026-12-28 ([Android](guide-expo-phone-trial.md), [iPhone](guide-expo-ios-trial.md)); liên kết sâu trên iPhone chờ [expo#52832](https://github.com/expo/expo/issues/52832) | **P2** | 0,5 | Có (thiết bị) |
| — | Thử deploy `prod` thật trên VPS tạm: TLS, duyệt `prod`, rollback có migration, mất server ([plan](plan-vps-prod-trial.md)) | **P1** | chưa ước lượng | Có (2 VPS, domain, bucket) |
| — | Backup trên server thật: cron của Debian/Ubuntu, `rclone` tới S3 thật, khoá chỉ có quyền ghi, dump nhiều GB (BK-14); gộp vào lần thử VPS tạm | **P2** | 0,5 | Có (server, bucket) |
| 7 | Chạy thật trên AWS sandbox theo [`aws-sandbox-checklist.md`](aws-sandbox-checklist.md), gồm tài khoản `app_api` trên RDS (DA-18) | **P2** | 1–1,5 | Có (tài khoản AWS, ≈ 20 USD) |
| 8 | Build thử trên EAS, gồm cài workspace pnpm và phần native của Sentry | **P2** | 0,5 | Có (`EXPO_TOKEN`, thiết bị) |
| 12 | 6e: `cc-ai-stack metrics`, sau khi A7 có dữ liệu thật | **P3** | 2,5 | Không |
| 13 | Phát hành `1.0.1`: merge PR, chạy workflow `release`, duyệt `publish` | **P1** | 0,1 | Có |
| 14 | Windows: `core.autocrlf=true`, `.gitattributes`, regex `\/` ở `documentFiles` của `session-start`, hook và status line | **P3** | 1 | Có (máy Windows) |

## 3. Việc nhỏ

| Việc | Ưu tiên | Ghi chú |
|---|---|---|
| CI: theo dõi 3 đêm sau khi thêm retry kéo image | P2 | [`plan-ci-image-pull-retry.md`](plan-ci-image-pull-retry.md) |
| Pilot: đổi `data.storage: local` thành `local-volume` trong manifest | P2 | Làm ở repo pilot khi lên `0.15.0`; giá trị `local` làm `update` dừng |
| Workflow sinh ra có `pipelineEnvs` chưa chạy trên GitHub Actions thật | P2 | Kiểm ở pilot khi lên `0.15.0` |
| Sentry chưa gửi tới tài khoản thật; source map của mobile chưa được upload | P3 | |
| `environment:` trên repo private gói Free chạy thế nào | P3 | Mục M0 của plan chặn deploy `prod` |
| Diễn tập skill `incident` trên dự án chạy compose local; chạy lại các eval `infra-*` | P3 | Sandbox eval trên máy chạy không chạy được Bash |
| Kiểm tay quy tắc trên Copilot, Gemini CLI, Windsurf; đánh giá `.devin/rules/` và Antigravity CLI | P3 | Cách kiểm: [`manual-test-6d-agents.md`](manual-test-6d-agents.md) |
| Thử hook chặn lệnh trên Codex và Cursor thật | P2 | Đã triển khai, chưa thử: [plan](plan-agent-guard-hooks.md), case AG-09 |
| Pack storage (upload, volume hoặc bucket, sao lưu file) | P3 | [Plan](plan-storage-pack.md), chờ duyệt |
| Pack realtime, bắt đầu bằng SSE | P3 | [Plan](plan-realtime-sse-pack.md), chờ duyệt |
| `add i18n` cho dự án đã sinh; nút đổi ngôn ngữ trong app mobile | P3 | [Plan](plan-i18n-add-and-mobile-switch.md), chờ duyệt |

## 4. Thứ tự đề xuất

1. Phát hành `1.0.1` (#13), rồi thử `prod` trên VPS tạm (gồm BK-14).
2. Đưa pilot lên bản mới nhất (kèm hai việc pilot ở mục 3).
3. #7, #8 khi có tài khoản.

## 5. Việc cần bạn quyết định

1. Có tài khoản AWS sandbox và `EXPO_TOKEN` cho #7, #8 không?
2. Duyệt [`plan-vps-prod-trial.md`](plan-vps-prod-trial.md) và chọn nhà cung cấp VPS, S3?
