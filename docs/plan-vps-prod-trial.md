# Plan: thử deploy `prod` thật trên VPS tạm

- **Trạng thái:** Chờ duyệt, chưa triển khai
- **Ngày tạo:** 2026-12-28
- **Nguồn:** giới hạn của pilot A7 (`git show 3255408:docs/plan-pilot-a7.md`, mục 8); BK-14 và #13 trong [`remaining-work.md`](remaining-work.md)
- **Bản kiểm:** `cc-ai-stack` bản phát hành mới nhất lúc bắt đầu (viết theo `0.15.0`)

Repo này public: không ghi IP, domain, tên bucket hay secret thật vào file này.

## 1. Mục tiêu

Chạy đúng những gì bản đó sinh ra cho `vps-compose`, **không sửa tay**, trên server riêng và theo đúng runbook. Người dùng đã quyết định phát hành `1.0.0` trước (2026-12-28); lần thử này kiểm các phần `CHANGELOG` ghi là chưa chạy thật.

| Trong phạm vi | Ngoài phạm vi |
|---|---|
| Server riêng, Caddy tự cấp TLS | AWS, EAS, Expo trên thiết bị, Windows |
| Deploy `dev` từ GitHub qua SSH; `prod` bằng tay và bằng tag có người duyệt | Stack khác `nest-next-pg` (CI đã chạy trên VPS giả lập) |
| Rollback qua một bản có migration | Repo private: quyền environment khác nhau theo gói |
| Backup mã hoá hằng ngày lên S3, dựng lại sau khi mất server | Server arm64, tải cao |

## 2. Kết quả khảo sát

CI (`ci/deploy-e2e.sh`, `ci/deploy-upgrade-e2e.sh`) đã chạy script deploy trên VPS giả lập. Phần CI không kiểm được là lý do của plan này:

| Phần | Vì sao chưa được kiểm |
|---|---|
| Chứng chỉ TLS | `health_check` dùng `curl -k`, nên deploy vẫn báo thành công khi **chưa có** chứng chỉ. Phải kiểm từ ngoài, không dùng `-k` |
| `deploy.yml` nguyên bản | Pilot đã thay bằng self-hosted runner; `ci-deploy.sh` qua SSH chưa chạy từ GitHub |
| Duyệt `prod` (`PROD_DEPLOY`, required reviewers) | Chưa có repo nào bật |
| Cron, `age`, `rclone` cài bằng `apt` | Mới chạy trong container |
| Khoá S3 chỉ ghi | `rclone` có thể cần thêm quyền đọc để tra file. Runbook chỉ gợi ý `no_check_bucket` |
| Khởi động lại máy | Chưa kiểm container tự lên lại |

Lỗi nhỏ đã thấy: `backup.sh` và `.env.prod.example` nhắc mục "Backups" của runbook, trong khi tên mục là "Backup and restore". Sửa riêng, không chặn lần thử.

**Ảnh hưởng tới code:** plan không sửa code của repo này. Lỗi tìm được sẽ có việc sửa riêng, kèm test.

## 3. Thiết kế

- **Dự án thử:** sinh mới bằng preset `nest-next-pg`, không dùng dự án pilot. Pilot đã sửa nhiều phần deploy và có dữ liệu thật.
- **Repo thử: public.** Repo public có đủ environment và required reviewers. Repo chỉ chứa code do tool sinh ra.
- **2 VPS:**

| Server | Vai trò ban đầu | Sau đó |
|---|---|---|
| A | `prod` | Tắt nguồn để giả lập mất server |
| B | `dev` | Cài lại hệ điều hành, thành server `prod` mới |

Cấu hình mỗi VPS (hai máy giống nhau, tính tiền theo giờ):

| Mục | Đề xuất | Tối thiểu |
|---|---|---|
| Hệ điều hành | Ubuntu 24.04 LTS | Ubuntu LTS |
| CPU | 2 vCPU **x86_64** | 1 vCPU x86_64. Không dùng ARM: image được build cho x86_64 |
| RAM | 4 GB | 2 GB (ước lượng, chưa đo) |
| Đĩa | SSD 50 GB | 40 GB, vì VT-16 cần chỗ cho dữ liệu, dump và file `.age` cùng lúc |
| Mạng | IPv4 public, không đổi khi khởi động lại | |

Nhà cung cấp có credit dùng thử (tra ngày 2026-12-28, chỉ cho tài khoản mới, kiểm lại khi đăng ký):

| Nhà cung cấp | Credit | Dùng cho plan này |
|---|---|---|
| DigitalOcean | 200 USD, 60 ngày | Hợp nhất cho VPS; bucket dùng nơi khác |
| AWS | 100 USD, thêm tới 100 USD; gói Free kéo dài 6 tháng | `c7i-flex.large`; S3 tạo được khoá chỉ ghi |
| Google Cloud | 300 USD, 90 ngày | `e2-medium` |
| Oracle Always Free | Không hết hạn | **Không hợp**: máy x86 chỉ có 1 GB RAM, máy lớn hơn là ARM |

Nơi không có chức năng cài lại hệ điều hành thì ở M6 tạo máy mới thay cho B.

## 4. Bạn cần chuẩn bị

| # | Việc | Ghi chú |
|---|---|---|
| 1 | Hai VPS ở mục 3 | Mở cổng 22, 80, 443 TCP và 443 UDP ở firewall của nhà cung cấp |
| 2 | Hai subdomain (`dev`, `prod`), TTL thấp | Trỏ thẳng về server, **tắt proxy** của Cloudflare nếu dùng |
| 3 | Bucket S3 bật versioning, có hai khoá: một chỉ ghi, một chỉ đọc | Chọn nơi tạo được khoá chỉ ghi, như AWS S3 hoặc Backblaze B2 |
| 4 | Repo GitHub public trống, và token `read:packages` | Token để server kéo image từ GHCR |
| 5 | Cặp khoá `age` tạo trên máy bạn | Khoá riêng không bao giờ lên server |

**Secret không gửi qua chat.** Mật khẩu trong `.env` được sinh ngay trên server bằng `openssl rand`; token và khoá S3 do bạn tự nhập trong terminal.

## 5. Các bước

Claude chạy lệnh qua SSH và hỏi trước mỗi bước làm thay đổi `prod`. Nếu một bước chỉ qua được nhờ sửa file sinh ra thì ghi thành phát hiện, không tính là đạt.

### M0. Dự án thử

- [ ] `init` với preset `nest-next-pg`, `scaffold`, `pnpm install`, commit cả lockfile
- [ ] `ci.yml` xanh trên GitHub

### M1. Server và deploy `dev` (server B)

- [ ] Làm mục "First time" của runbook: user deploy, Docker, `DEPLOY_PATH`, `.env`, đăng nhập GHCR
- [ ] Environment `dev` trên GitHub: secret và variable, khoá SSH riêng
- [ ] Push lên `main`, `deploy.yml` deploy được `dev`

### M2. `prod` bằng tay và TLS (server A)

- [ ] Deploy theo mục "`prod` by hand" với image đã chạy trên `dev`, để `DOMAIN` trống
- [ ] Trỏ DNS, đặt `DOMAIN`, deploy lại cùng tag
- [ ] Kiểm TLS, header, cookie, cổng mở; test trình duyệt (mục 6)
- [ ] Khởi động lại server

### M3. `prod` từ GitHub

- [ ] Đẩy tag `v0.0.1` khi **chưa** đặt `PROD_DEPLOY`: không deploy, có cảnh báo
- [ ] Bật required reviewers cho environment `prod` với khoá SSH riêng, rồi đặt `PROD_DEPLOY=github`
- [ ] Đẩy tag `v0.0.2`: từ chối một lần, chạy lại rồi duyệt

### M4. Migration và rollback

- [ ] Deploy bản có migration thêm cột, rồi `rollback.sh`, rồi deploy lại
- [ ] Deploy bản có migration cố ý lỗi: bản cũ vẫn chạy; gỡ theo mục "If a migration fails"

### M5. Backup (BK-14)

- [ ] Cài `age`, `rclone` bằng `apt`; cấu hình khoá S3 chỉ ghi
- [ ] `backup-cron.sh install` với giờ sau đó vài phút, đợi cron tự chạy
- [ ] Nạp vài GB dữ liệu khó nén vào một bảng tạm, chạy `backup.sh daily`, rồi xoá bảng
- [ ] Thử ghi đè và xoá bản sao bằng khoá trên server

### M6. Mất server

- [ ] Ghi số dòng từng bảng, chạy `backup.sh daily`, rồi **tắt nguồn** A (chưa xoá)
- [ ] Cài lại hệ điều hành cho B, làm theo "On a new server" của runbook, chỉ dùng bản sao trên S3
- [ ] Giải mã trên máy bạn, khôi phục, deploy, đổi DNS, ghi thời gian từ lúc tắt A tới lúc web chạy lại

### M7. Tuỳ chọn: `pipelineEnvs`

- [ ] Đặt `infra.pipelineEnvs: [dev]`, chạy `update`, đẩy tag `v*`: không có run deploy `prod`

### M8. Dọn dẹp và kết luận

- [ ] Bạn xác nhận rồi mới xoá: hai VPS, bản ghi DNS, bucket, repo thử, package GHCR
- [ ] Thu hồi token `read:packages`, khoá S3 và khoá SSH
- [ ] Ghi kết quả vào mục 9, cập nhật `remaining-work.md`

## 6. Ma trận test

P0 bắt buộc đạt. P1 trượt thì phải có bản vá hoặc việc theo dõi.

| ID | Case | Mong đợi | Ưu tiên |
|---|---|---|---|
| VT-01 | Push lên `main` | `dev` chạy đúng commit, `/api/health` trả `ok` | P0 |
| VT-02 | Deploy `prod` vào server có `DEPLOY_ENV=dev` | Bị từ chối, không đổi gì | P0 |
| VT-03 | Deploy `prod` bằng tay theo runbook | Chạy được, không cần bước ngoài runbook | P0 |
| VT-04 | `https://<domain>` từ máy khác, không `-k` | Chứng chỉ hợp lệ, HTTP chuyển sang HTTPS, có HSTS | P0 |
| VT-05 | Quét cổng từ ngoài | Chỉ mở 22, 80, 443; database và API không mở | P0 |
| VT-06 | Đăng ký, đăng nhập, thêm item, đăng xuất trên `prod` | Chạy đúng, cookie có `Secure` và `HttpOnly` | P0 |
| VT-07 | `AUTH_REGISTRATION=closed` | Không tạo được tài khoản mới, tài khoản cũ vẫn đăng nhập | P1 |
| VT-08 | Khởi động lại server | Mọi service tự lên, dữ liệu và chứng chỉ còn | P0 |
| VT-09 | Tag `v*` khi chưa có `PROD_DEPLOY` | `prod` không đổi, run có cảnh báo | P0 |
| VT-10 | Tag `v*` khi có `PROD_DEPLOY` | Chờ duyệt; từ chối thì không deploy, duyệt thì deploy | P0 |
| VT-11 | Rollback qua một migration thêm cột | Bản cũ healthy, dữ liệu còn, deploy lại được | P0 |
| VT-12 | Migration lỗi | Bản cũ vẫn phục vụ, gỡ được theo runbook | P1 |
| VT-13 | Cron tự chạy | Có `.daily.dump`, `status` báo đúng, file `.age` lên bucket | P0 |
| VT-14 | Khoá S3 chỉ ghi | Chép lên được. Nếu cần thêm quyền thì ghi rõ vào runbook | P1 |
| VT-15 | Xoá hoặc ghi đè bản sao từ server | Không làm mất phiên bản cũ | P1 |
| VT-16 | Dump vài GB | Backup xong, không đầy đĩa, app vẫn phản hồi | P1 |
| VT-17 | Dựng lại từ bản sao trên S3 | Số dòng khớp, đăng nhập được bằng tài khoản cũ | P0 |
| VT-18 | Tìm secret trong log container và log Actions | Không có | P0 |
| VT-19 | `pipelineEnvs: [dev]` trên Actions thật | Tag `v*` không deploy gì | P2 |

**Ba round test:** round 1 là `pnpm test` và `ci.yml` của dự án thử. Round 2 dùng Claude in Chrome cho VT-06 trên `prod`. Round 3 dùng Playwright cho VT-06, VT-07 và lỗi console. Bug tìm được phải có test tái hiện trong repo này, ưu tiên `ci/deploy-e2e.sh`.

## 7. Rủi ro

| Rủi ro | Cách xử lý |
|---|---|
| Quên xoá VPS, tốn tiền | M8 là bước bắt buộc; đặt cảnh báo chi phí ở nhà cung cấp |
| Let's Encrypt giới hạn số chứng chỉ cho cùng một tên miền | Chỉ đặt `DOMAIN` khi DNS đã đúng; không xoá volume `caddy-data` để thử lại |
| HSTS giữ một năm trong trình duyệt | Dùng subdomain riêng cho lần thử, không dùng domain đang có người dùng |
| App mở ra Internet trong lúc thử | Chỉ dùng dữ liệu giả; đóng đăng ký sau VT-06 |
| Mất dữ liệu trước khi khôi phục xong | Chỉ tắt nguồn A, xoá sau khi VT-17 đạt |
| Lẫn với server hoặc khoá đang dùng thật | Khoá SSH, token và bucket đều tạo mới cho lần thử |

**Dừng lại và hỏi bạn khi:** có secret bị lộ, phải sửa file sinh ra mới đi tiếp được, hoặc chứng chỉ không cấp được sau hai lần thử.

## 8. Tiêu chí đạt

- **Đạt:** mọi case P0 đạt mà không sửa tay file sinh ra; P1 trượt đều có bản vá hoặc việc theo dõi.
- **Không đạt:** có case P0 trượt. Vá, phát hành `1.0.x`, rồi chạy lại các case bị ảnh hưởng.

Đạt thì bỏ phần VPS khỏi danh sách "chưa chạy thật" trong README.

### Cần bạn quyết định

1. Duyệt hướng 2 VPS và repo thử public?
2. Dùng nhà cung cấp VPS và S3 nào?
3. Có làm M7 không? Đề xuất: có, vì repo thử đã sẵn.

## 9. Kết quả

Chưa chạy.
