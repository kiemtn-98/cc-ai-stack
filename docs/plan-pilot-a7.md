# Pilot A7 — dự án thật từ repo trống đến deploy đầu tiên

- **Trạng thái:** Đã đóng ngày 2026-12-28, đạt 8/8 tiêu chí trên môi trường `dev`; người dùng quyết định phát hành `1.0.0`
- **Ngày tạo:** 2026-12-15
- **Bản kiểm:** CLI và plugin `cc` `0.14.1` lúc bắt đầu; `0.14.2` (sửa F-01) đã phát hành, dùng `npx cc-ai-stack@latest update`
- **Nguồn:** mục A7 trong [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md), [`remaining-work.md`](remaining-work.md) #4, C-VPS-01 trong `plan-phase-3b.md`, [`guide-new-project.md`](guide-new-project.md)

## 1. Mục tiêu và phạm vi

Kiểm xem `cc-ai-stack` và plugin `cc` có dẫn được một dự án thật từ repo trống đến bản deploy đầu tiên mà không phải sửa tay skill. A7 là điều kiện để gắn tag `v1.0`.

| | Nội dung |
|---|---|
| Trong phạm vi | `init`, `/cc:kickoff`, ít nhất 1 feature thật, CI, deploy VPS, rollback, backup |
| Ngoài phạm vi | AWS, Expo/EAS, `adopt`, Windows, auth `self-jwt` sinh sẵn (6a chưa làm) |
| Preset | T1: `nest-next-pg` (đề xuất) hoặc `nest-react-pg` |

`scaffold` chưa sinh phần auth, dù khai báo `self-jwt` hay `self-session`. Nếu dự án cần đăng nhập thì auth là một feature làm trong pilot.

## 2. Ảnh hưởng và rủi ro

Plan này không sửa code trong repo. Lỗi tìm được sẽ tạo việc sửa riêng.

| Rủi ro | Cách xử lý |
|---|---|
| Repo `cc-ai-stack` là PUBLIC | Không ghi vào đây tên dự án, domain, IP, nghiệp vụ, code hay log chưa lọc của dự án pilot |
| Mỗi môi trường cần server riêng (proxy chiếm cổng 80/443) | Quyết định ở bước 0: 2 VPS cho `dev` và `prod`, hoặc 1 VPS và chỉ khai báo 1 môi trường |
| Repo private gói Free, Pro, Team không bật được required reviewers; gói Free còn không có environment (tài liệu GitHub, kiểm 2026-12-15) | Xem phát hiện F-01 ở mục 8 |
| Deploy thật `vps-compose` chưa từng chạy | Lần đầu làm trên server chưa có dữ liệu cần giữ |
| Mất dữ liệu | Không chạy `docker compose down -v`, `docker volume rm`, `docker volume prune` |

## 3. Quy ước khi chạy pilot

1. Làm trong session Claude Code mở **tại thư mục dự án pilot**, không điều khiển từ repo `cc-ai-stack`.
2. Dùng bản đã phát hành (`npx cc-ai-stack@latest`, plugin `cc` đã cập nhật).
3. Không sửa tay file của plugin `cc` (skill, hook, agent) trong lúc pilot.
4. Lỗi của `cc-ai-stack` thì sửa ở repo này, thêm test, phát hành bản vá, rồi `claude plugin update cc@cc-ai-stack` hoặc `npx cc-ai-stack@latest update` ở dự án pilot.
5. Mọi can thiệp ngoài luồng đều ghi vào nhật ký, kể cả việc nhỏ.

### Phân loại can thiệp

| Mã | Nghĩa | Ảnh hưởng tới kết quả A7 |
|---|---|---|
| `OK` | Duyệt ở cổng duyệt, trả lời câu hỏi, đăng nhập, cấp secret, thao tác trên VPS/DNS theo runbook | Không |
| `NHẮC` | Phải nhắc Claude làm đúng quy trình (bỏ bước, quên test, chọn sai skill) | Không trượt, nhưng phải thành eval (A6) |
| `SỬA-CODE` | Code hoặc file do tool sinh ra bị lỗi, phải sửa tay | Không trượt nếu có test tái hiện (A1, A2, A4 hoặc A5) và bản vá |
| `SỬA-SKILL` | Phải sửa skill, hook hoặc agent giữa chừng thì mới đi tiếp được | **Trượt**, chạy lại pilot từ bước bị ảnh hưởng sau khi có bản vá |

Mức độ lỗi: `chặn` (không đi tiếp được), `lớn` (có đường vòng), `nhỏ` (khó chịu, không cản).

## 4. Checklist

### Bước 0 — Chuẩn bị

- [x] Chọn dự án thật, bắt đầu từ repo trống
- [ ] `npx cc-ai-stack@latest doctor` đạt
- [ ] Plugin `cc` đúng bản mới nhất (`claude plugin marketplace update cc-ai-stack`, `claude plugin update cc@cc-ai-stack`)
- [x] Quyết định số môi trường và số VPS (mục 2)
- [ ] VPS: Ubuntu LTS, x86_64, Docker >= 24 có compose plugin, `curl`, `flock`; mở cổng 80, 443 (TCP) và 443 (UDP)
- [ ] Có domain hoặc subdomain để trỏ về VPS
- [ ] Kiểm gói GitHub có bật được required reviewers cho repo pilot không

### Bước 1 — Khởi tạo

- [ ] `npx cc-ai-stack@latest init <tên> --preset nest-next-pg --lang vi`, chọn môi trường theo bước 0
- [ ] `.claude-stack/project.yaml`, `CLAUDE.md`, `AGENTS.md` đúng với câu trả lời
- [ ] Mở `claude`, tin cậy marketplace, các lệnh `/cc:*` có mặt
- [x] Tạo repo GitHub (`gh repo create ...`)

### Bước 2 — Kickoff (`/cc:kickoff`)

- [x] `docs/prd.md` được duyệt
- [x] `docs/adr/`, `docs/architecture.md` được duyệt
- [x] `docs/infra.md` được duyệt, đúng số môi trường, secret chỉ ghi tên
- [x] Scaffold xong, không phải sửa tay để chạy được
- [ ] `docs/backlog.md` được duyệt, issue được tạo trên GitHub
- [ ] Sau mỗi bước có khối "Bước tiếp theo" đúng; `/clear` rồi `/cc:next` vẫn đúng chỗ

### Bước 3 — Chạy local

- [ ] `.env` tạo từ `.env.example`; `pnpm db:up`, `pnpm db:migrate`, `pnpm dev` chạy được
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm e2e`, `pnpm build` đạt
- [ ] Ghi số test và coverage ban đầu vào nhật ký

### Bước 4 — Feature đầu tiên

- [ ] `/cc:dev-workflow #<issue>`: ma trận test case được duyệt trước plan
- [ ] Không có code nào bị sửa trước khi plan được duyệt
- [ ] `/cc:dev-implement`: test trước, code sau; có migration nếu feature cần
- [ ] `/cc:dev-review` chạy và các phát hiện được xử lý
- [x] PR mở và được merge (trạng thái run của `ci.yml` chưa đối chiếu từ máy này)
- [ ] Ít nhất 1 bug đi qua `/cc:dev-bugfix` (nếu trong pilot không phát sinh bug thì ghi "không phát sinh")

### Bước 5 — Deploy đầu tiên (`/cc:dev-deploy`, theo `docs/runbook-deploy.md`)

- [ ] User deploy, `DEPLOY_PATH`, `.env` trên server (đặt `POSTGRES_PASSWORD`, và `DEPLOY_ENV` từ bản `0.14.2`)
- [ ] Secret `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS`; variable `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH` cho từng environment
- [ ] Server pull được image từ GHCR
- [x] `deploy.yml` build và deploy thành công
- [ ] DNS trỏ đúng, đặt `DOMAIN`, Caddy cấp được chứng chỉ TLS
- [x] `https://<host>/api/health` trả `ok`, trang chủ mở được, `.deploy/current` đúng tag
- [ ] Skill hỏi xác nhận ở từng cổng, không tự chạy lệnh trên server khi chưa được duyệt

### Bước 6 — Vận hành

Lệnh chi tiết cho bước 6 và 7: [`guide-pilot-a7-close.md`](guide-pilot-a7-close.md).

- [x] Deploy lần 2 có migration: có bản dump trong `backups/` trước khi migrate
- [x] `bash scripts/rollback.sh` quay về bản trước, app vẫn healthy, sau đó deploy lại bản mới
- [x] Đọc được bản dump và khôi phục thử vào database tạm, ghi ngày vào `docs/infra.md`
- [x] Hai push liên tiếp lên `main`: run cũ không deploy đè run mới (kiểm `concurrency`, sửa từ `0.14.1`)
- [ ] Nếu có `prod`: tag `v*` deploy `prod` đúng cách duyệt đã chọn (không áp dụng: pilot chưa có server `prod`)

### Bước 7 — Đóng pilot

- [x] Mọi dòng `NHẮC` và `SỬA-CODE` đã có test hoặc eval, hoặc có việc theo dõi ghi rõ
- [x] Cập nhật mục 8 của file này
- [x] Đánh dấu #4 trong `remaining-work.md`
- [x] Quyết định gắn `v1.0`: phát hành `1.0.0` (2026-12-28)

## 5. Tiêu chí đạt

| # | Tiêu chí | Cách kiểm |
|---|---|---|
| 1 | Bắt đầu từ repo trống, dùng preset T1 | `git log` đầu tiên, `.claude-stack/project.yaml` |
| 2 | App chạy trên VPS qua HTTPS, do `deploy.yml` đưa lên | `/api/health`, run trên GitHub Actions |
| 3 | Ít nhất 1 feature đi hết vòng ma trận → plan → code → review → PR → deploy | File trong `docs/` và PR |
| 4 | Không có can thiệp `SỬA-SKILL` | Nhật ký |
| 5 | Không có lỗi `chặn` còn mở | Nhật ký |
| 6 | Mọi lỗi được chuyển thành test A1–A6 hoặc việc theo dõi | Bảng ở mục 8 |
| 7 | Rollback và khôi phục thử thành công | Nhật ký bước 6 |
| 8 | Không mất dữ liệu, không lộ secret trong git hay log | Nhật ký, kiểm `git log` |

**Đạt:** đủ cả 8. **Đạt một phần:** đạt 1–3 và 8 nhưng còn mục khác chưa xong, chưa gắn `v1.0`. **Không đạt:** không tới được bước deploy hoặc vi phạm tiêu chí 8.

## 6. Mẫu nhật ký

Chép khối dưới đây vào `docs/pilot-a7-log.md` của dự án pilot. Ghi ngay khi gặp, không đợi cuối buổi.

```markdown
# Nhật ký pilot A7

- Ngày bắt đầu:
- CLI / plugin cc:
- Preset:
- Môi trường và số VPS:

## Tiến độ

| Bước | Trạng thái (chưa / đang / xong) | Ngày | Ghi chú |
|---|---|---|---|
| 0 Chuẩn bị | | | |
| 1 Khởi tạo | | | |
| 2 Kickoff | | | |
| 3 Chạy local | | | |
| 4 Feature đầu tiên | | | |
| 5 Deploy đầu tiên | | | |
| 6 Vận hành | | | |
| 7 Đóng pilot | | | |

## Phát hiện và can thiệp

### P-01 — <tiêu đề ngắn>

- Ngày / bước:
- Phiên bản:
- Loại: OK / NHẮC / SỬA-CODE / SỬA-SKILL
- Mức độ: chặn / lớn / nhỏ
- Đã làm gì (lệnh hoặc câu nói):
- Mong đợi:
- Thực tế:
- Log rút gọn (đã xoá secret, domain, IP):
- Đường vòng đã dùng:

## Số liệu

| Mốc | Test (pass/tổng) | Coverage | Ghi chú |
|---|---|---|---|
| Sau scaffold | | | |
| Sau feature đầu | | | |
| Lúc đóng pilot | | | |
```

## 7. Cách theo dõi từ repo này

1. Trong session mở tại `cc-ai-stack`, chạy `/add-dir <đường dẫn dự án pilot>`.
2. Bảo "cập nhật tiến độ A7". Claude đọc `docs/pilot-a7-log.md` và `git log` bên đó (không sửa gì ở dự án pilot), rồi cập nhật mục 8.
3. Chỉ chép sang đây trạng thái bước và lỗi của `cc-ai-stack`, đã bỏ thông tin riêng của dự án.

Không có theo dõi nền: tiến độ chỉ được cập nhật khi bạn yêu cầu.

## 8. Tiến độ và kết quả

Cập nhật 2026-12-28 theo nhật ký đóng pilot, `git log` của dự án pilot (chỉ đọc) và xác nhận của người dùng. Các bước đóng pilot được chạy trong session ở dự án pilot theo [`guide-pilot-a7-close.md`](guide-pilot-a7-close.md).

| Bước | Trạng thái | Ngày |
|---|---|---|
| 0 Chuẩn bị | Xong cho `dev` (dùng server sẵn có, có domain); VPS `prod` chưa | 2026-12-16 |
| 1 Khởi tạo | Xong, đã có repo GitHub | 2026-12-16 |
| 2 Kickoff | Xong; backlog bỏ qua theo quyết định của dự án | 2026-12-15 |
| 3 Chạy local | Xong (app được phát triển và test liên tục) | 2026-12-26 |
| 4 Feature đầu tiên | Xong, nhiều feature đi qua ma trận test, plan và PR | 2026-12-26 |
| 5 Deploy đầu tiên | **Xong cho `dev`**: `deploy.yml` chạy trên self-hosted runner, sau proxy có sẵn; `/api/health` và trang chủ qua HTTPS trả 200. `prod` chưa | 2026-12-16 |
| 6 Vận hành | Xong cho `dev`: rollback rồi deploy lại, khôi phục thử vào database tạm, deploy có migration tạo dump trước, hai merge sát nhau deploy đúng commit mới nhất | 2026-12-28 |
| 7 Đóng pilot | Xong | 2026-12-28 |

| Phát hiện | Loại | Mức độ | Test / eval / việc theo dõi | Bản vá |
|---|---|---|---|---|
| F-01: `deploy.yml`, skill `infra` và runbook giả định có environment secret và required reviewers. Với secret ở mức repository, chạy `prod` sẽ deploy vào server của `dev` | SỬA-CODE | lớn | Đã sửa, có test: `plan-deploy-prod-guard.md` | Đã phát hành `0.14.2` (2026-12-15) |
| F-02: `docker-compose.prod.yml` cho API dùng chung tài khoản superuser với migration | SỬA-CODE | lớn | Dự án pilot đã tách tài khoản (2026-12-16). Đã làm cho `deploy-vps-compose` và `aws-ecs` | Đã merge (PR #121, #137), phát hành cùng `0.15.0` |
| F-03: `backup.sh` không mã hoá, không hẹn giờ, chỉ chép ra ngoài bằng `rsync` | Yêu cầu thêm | nhỏ | Đã làm cho `deploy-vps-compose`; còn thử trên server thật (BK-14) | Đã merge (PR #138), phát hành cùng `0.15.0` |
| F-04: ngưỡng coverage sinh sẵn chỉ có lines và statements; web chỉ đo `src/items/**` | SỬA-CODE | nhỏ | Đã sửa (PR #120): `plan-ci-artifact-coverage.md` | Phát hành cùng `0.15.0` |
| F-05: `ci.yml` sinh sẵn tải artifact lên; dự án bỏ vì hết quota artifact của tài khoản | SỬA-CODE | nhỏ | Đã sửa (PR #120): `plan-ci-artifact-coverage.md` | Phát hành cùng `0.15.0` |
| F-06: `rollback.sh` không kéo được image vì server không giữ đăng nhập registry, nên chỉ quay được về image còn trên server | Ghi nhận | nhỏ | Theo thiết kế: script cảnh báo rồi dùng image sẵn có, `prune-images.sh` giữ bản trước. Không tạo việc sửa | — |

Deploy vào server dùng chung (đã có proxy giữ cổng 80 và 443) cũng buộc dự án sửa nhiều ở workflow, compose và `Caddyfile`. Tool chỉ hỗ trợ server riêng, nên đây là giới hạn phạm vi, chưa tính là lỗi.

| Tiêu chí (mục 5) | Kết quả |
|---|---|
| 1 Repo trống, preset T1 | Đạt |
| 2 Chạy trên VPS qua HTTPS, do `deploy.yml` đưa lên | Đạt cho `dev` |
| 3 Feature đi hết vòng tới deploy | Đạt |
| 4 Không có `SỬA-SKILL` | Đạt (người dùng xác nhận) |
| 5 Không còn lỗi `chặn` | Đạt |
| 6 Mọi lỗi thành test hoặc việc theo dõi | Đạt (F-01 đến F-06) |
| 7 Rollback và khôi phục thử | Đạt |
| 8 Không mất dữ liệu, không lộ secret | Đạt: số dòng và volume không đổi, secret không có trong log, gitleaks không phát hiện |

Kết luận: **A7 đạt** theo tiêu chí ở mục 5.

Giới hạn của kết quả:

- Chỉ chạy trên `dev`, server dùng chung. Caddy tự cấp TLS, deploy `prod`, server riêng và backup ra ngoài VPS chưa chạy thật.
- Rollback diễn tập giữa hai bản không có migration.
- Pilot dùng CLI `0.14.2` và plugin `cc` `0.14.1`; `0.15.0` chưa được kiểm trên pilot.
- Không phát sinh bug nào đi qua `/cc:dev-bugfix`.
