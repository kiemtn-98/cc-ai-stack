# Việc còn lại và độ ưu tiên

- **Trạng thái:** Danh sách việc chưa xong, chờ người dùng chọn
- **Ngày tạo:** 2026-12-14. **Rà toàn bộ docs:** 2026-12-29
- **Plan còn mở:** [`plan-vps-prod-trial.md`](plan-vps-prod-trial.md) (chờ duyệt), [`plan-phase-6e-metrics.md`](plan-phase-6e-metrics.md) (đã merge, còn chạy trên dữ liệu issue thật). Plan tổng: [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md)

Plan và hướng dẫn đã xong được xoá khỏi repo, vẫn còn trong git:

- Xoá ngày 2026-12-29 (hook guard, `add i18n`, storage, realtime, retry CI, việc P3, pilot A7, kiểm tay 6d, thử iPhone): `git show 3255408:docs/<tên file>`
- Xoá ngày 2026-12-27 (plan các giai đoạn 1–6): `git show cbfa26e:docs/<tên file>`

## 1. Hiện trạng

| Hạng mục | Trạng thái |
|---|---|
| Bản trên npm | CLI `1.1.1` (2026-12-29), plugin `cc` `0.15.1` |
| CI | PR #165: 79 job đạt, gồm `deploy-e2e` (realtime qua Caddy; file còn sau deploy và khôi phục được). Lịch hằng đêm xanh đêm 2026-12-29, lượt đầu tiên từ 2026-12-14 |
| Pilot A7 | Đóng 2026-12-28, đạt 8/8 tiêu chí trên `dev`. Chỉ chạy trên server dùng chung, bằng CLI `0.14.2`; `prod` và server riêng chưa chạy thật. Đã lên bản mới ngày 2026-12-29: `update` chạy xong với `data.storage: local-volume`, workflow sinh ra có `pipelineEnvs` xanh trên GitHub Actions |
| Chưa từng kiểm trên môi trường thật | AWS, EAS, bản build của app Expo, Windows, hook guard trên Codex và Cursor |

## 2. Bảng ưu tiên

**P1** làm tiếp theo, **P2** làm khi có điều kiện, **P3** không gấp.

| # | Việc | Ưu tiên | Ngày | Cần người |
|---|---|---|---|---|
| — | Thử deploy `prod` thật trên VPS tạm: TLS, duyệt `prod`, rollback có migration, mất server ([plan](plan-vps-prod-trial.md)) | **P1** | chưa ước lượng | Có (2 VPS, domain, bucket) |
| — | Backup trên server thật: cron của Debian/Ubuntu, `rclone` tới S3 thật, khoá chỉ có quyền ghi, dump nhiều GB (BK-14), sao lưu file tải lên; gộp vào lần thử VPS tạm | **P2** | 0,5 | Có (server, bucket) |
| — | Thử app Expo trên máy thật, phần còn lại: nút đổi ngôn ngữ và danh sách tự cập nhật trên iPhone, TalkBack và VoiceOver với nút đổi ngôn ngữ (MS-05), màn lỗi, bản build. Android đã đạt ngày 2026-12-29 ([hướng dẫn](guide-expo-phone-trial.md) mục 10). Liên kết sâu trên iPhone chờ [expo#52832](https://github.com/expo/expo/issues/52832) | **P2** | 0,5 | Có (thiết bị) |
| — | Thử hook chặn lệnh trên Codex và Cursor thật (AG-09): trên dự án tạm, bảo agent chạy `docker compose down -v`, lệnh phải bị từ chối và volume còn nguyên. Codex phải duyệt hook bằng `/hooks` | **P2** | 0,25 | Có (Codex, Cursor) |
| 7 | Chạy thật trên AWS sandbox theo [`aws-sandbox-checklist.md`](aws-sandbox-checklist.md), gồm tài khoản `app_api` trên RDS (DA-18) | **P2** | 1–1,5 | Có (tài khoản AWS, ≈ 20 USD) |
| 8 | Build thử trên EAS, gồm cài workspace pnpm và phần native của Sentry | **P2** | 0,5 | Có (`EXPO_TOKEN`, thiết bị) |
| 12 | 6e: `cc-ai-stack metrics` đã merge ([plan](plan-phase-6e-metrics.md) mục 8), phát hành trong `1.2.0`; còn chạy trên repo có issue gắn nhãn | **P3** | 0,25 | Không |
| 14 | Windows: `core.autocrlf=true`, `.gitattributes`, regex `\/` ở `documentFiles` của `session-start`, hook và status line | **P3** | 1 | Có (máy Windows) |

## 3. Việc nhỏ

| Việc | Ưu tiên | Ghi chú |
|---|---|---|
| CI: Maven Central trả `403` làm đỏ nightly ngày 2026-12-30 (`parallel (spring-nuxt)`, [#176](https://github.com/kiemtn-98/cc-ai-stack/issues/176)) | P3 | Đêm 31/12 xanh trên cùng commit. Nếu lặp lại thì thêm retry hoặc cache cho Maven. Việc theo dõi retry kéo image đã xong: ba đêm 29–31/12 không lỗi kéo image, `C-WEB-01` không đỏ lại |
| Sentry chưa gửi tới tài khoản thật; source map của mobile chưa được upload | P3 | |
| `environment:` trên repo private gói Free chạy thế nào | P3 | |
| Diễn tập skill `incident` trên dự án chạy compose local; chạy lại các eval `infra-*` | P3 | Sandbox eval trên máy chạy không chạy được Bash |
| Kiểm tay quy tắc trên Copilot, Gemini CLI, Windsurf; đánh giá `.devin/rules/` và Antigravity CLI | P3 | Cách dựng dự án thử: `manual-test-6d-agents.md` trong git |
| Realtime: chưa thử qua ALB thật, mất mạng thật, tắt server với 50 luồng (RT-17) | P3 | |
| Spring: chưa thử lượt tải bị treo (cần JDK 25) | P3 | Theo tài liệu Tomcat đã có hạn đọc |

## 4. Chỉ làm khi có sản phẩm cần

- Storage PR 4: S3, R2, SeaweedFS cho 4 backend và Terraform (tách task role của API).
- Storage PR 5: tải file trong app Expo, `add storage`, skill, README.
- `add realtime` cho dự án đã sinh.

## 5. Thứ tự đề xuất

1. Thử `prod` trên VPS tạm (gồm BK-14).
2. Thử trên điện thoại, Codex và Cursor; #7, #8 khi có tài khoản.

## 6. Việc cần bạn quyết định

1. Duyệt [`plan-vps-prod-trial.md`](plan-vps-prod-trial.md) và chọn nhà cung cấp VPS, S3?
2. Có tài khoản AWS sandbox và `EXPO_TOKEN` cho #7, #8 không?
