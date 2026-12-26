# Việc còn lại, độ ưu tiên, thời gian và token ước lượng

- **Trạng thái:** Bản đánh giá, chờ người dùng chọn việc để triển khai (chưa sửa code)
- **Ngày tạo:** 2026-12-14
- **Nguồn:** `docs/plan-*.md` (đặc biệt mục "Việc còn mở", "Việc còn nợ", "Chưa kiểm"), `CHANGELOG.md` (mục Unreleased), `git log`, `git branch`
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md)

## 1. Hiện trạng tóm tắt

| Hạng mục | Trạng thái |
|---|---|
| Giai đoạn 0–5c | Xong và đã phát hành, bản mới nhất là `0.14.2` (CLI và plugin `cc`, phát hành 2026-12-15) |
| Chặn deploy nhầm môi trường, không phụ thuộc required reviewers (F-01 của pilot A7) | Xong và **đã phát hành `0.14.2`** (PR #98; [`plan-deploy-prod-guard.md`](plan-deploy-prod-guard.md)). Còn M0: kiểm job có `environment:` trên repo private gói Free |
| 6b statusline, 6c incident/postmortem, 6d agent khác | Xong và **đã phát hành `0.14.0`** ngày 2026-12-14 (PR #81–#84, release PR chore/release-0.14.0; npm `latest`, tag `cli--v0.14.0` và `cc--v0.14.0`) |
| Cấm agent tự xoá volume Docker | Xong và **đã phát hành `0.14.1`** (PR #92, #93, #94; [`plan-no-volume-delete.md`](plan-no-volume-delete.md)) |
| 6a auth, 6e metrics, 6f chạy song song | Plan đã duyệt, **chưa viết dòng code nào** |
| Pilot A7 (dự án thật từ repo trống đến deploy) | Không thấy ghi nhận đã làm. Đây là điều kiện để gắn tag `v1.0` |
| Kiểm trên môi trường thật (VPS, AWS, EAS, Windows) | Chưa có lần nào. Codex CLI và Cursor đã kiểm tay (xem `plan-phase-6d-other-agents.md` mục 8) |

Các số ngày dưới đây lấy từ plan gốc nếu đã có, còn lại là ước lượng mới. Các con số token chỉ là ước lượng thô, xem mục 5.

## 2. Bảng ưu tiên

Ký hiệu: **P0** nên làm ngay, **P1** làm tiếp theo, **P2** làm khi có điều kiện (cần tài khoản/thiết bị), **P3** nên làm nhưng không gấp. Cột "Cần người" là việc chỉ người dùng làm được (đăng nhập, tài khoản, thiết bị).

| # | Việc | Ưu tiên | Ngày | Token (M) | Cần người | Ghi chú |
|---|---|---|---|---|---|---|
| 1 | ✅ **Xong 2026-12-14** (≈ 6,3 USD, xem `plan-phase-6c-incident.md` mục 8; còn hạn chế Bash trong eval). Chạy eval A6 cho `incident-*`, `postmortem-*` và 2 eval mới của 6b, sửa mô tả skill nếu trượt | **P0** | 0,25–0,5 | 1–2 (+1,5–2,5 USD chạy eval) | Không | 6c ghi rõ "CẦN CHẠY LẠI EVAL A6 trước khi phát hành" |
| 2 | ✅ **Xong 2026-12-14**, `0.14.0` đã lên npm và GitHub Release. Phát hành `0.14.0` cho 6b+6c+6d: tăng version CLI và `cc`, chốt CHANGELOG, `release-check`, workflow `release` (RC lên `next` rồi bản chính) | **P0** | 0,25–0,5 | 0,5–1 | Có (duyệt environment `npm`, 2FA) | Khuyến nghị tách khỏi auth, vì auth đã được đổi sang `0.15.0` trong plan 6a |
| 3 | ✅ **Xong 2026-12-14** (C-AG-09 đạt; C-AG-10 đạt theo xác nhận của người dùng, xem `plan-phase-6d-other-agents.md` mục 8). Kiểm tay Codex CLI và Cursor, đọc tài liệu chính chủ 5 agent | **P0** | 0,5 | 1–2 | Có (máy có Codex và Cursor) | Việc theo dõi: quy tắc cấm `down -v`, `.devin/rules/`, Antigravity CLI |
| 4 | Pilot A7: dựng một dự án thật bằng preset T1 từ repo trống đến deploy đầu tiên, ghi mọi chỗ hỏng và chuyển thành test | **P1** | 1–2 | 3–6 | Có (VPS, domain, GitHub) | Gồm luôn việc deploy VPS thật của 3b (C-VPS-01, GHCR, DNS/TLS, `deploy.yml`). Chặn 6e và tag `v1.0`. Checklist và tiến độ: [`plan-pilot-a7.md`](plan-pilot-a7.md) |
| 5 | **6a — Auth `self-jwt`** (pack cho 4 backend, web React/Vue, Expo, `add auth`) | **P1** | 14 | 40–70 | Ít (chỉ duyệt PR) | Lấp khoảng trống lớn nhất: cả bốn backend khai báo `auth: self-jwt` nhưng `scaffold` in "declared but not generated". Chia 4 mốc, mỗi mốc một PR. Có thể làm M1 (NestJS + React) trước rồi dừng |
| 6 | ✅ **Xong 2026-12-14** (chưa commit, nằm ở Unreleased; xem mục 7). Sửa `deploy.yml`: `concurrency` để hai lần push liên tiếp không deploy bản cũ sau cùng, kèm test `global-error.tsx` | **P1** | 0,25 | 0,5 | Không | Lỗi có sẵn từ 0.6.0. Nên làm cùng #4 |
| 7 | Chạy thật trên AWS sandbox theo `docs/aws-sandbox-checklist.md` (5a), sửa lỗi ở `0.11.x` | **P2** | 1–1,5 | 3–5 | Có (tài khoản AWS, budget ≈ 20 USD) | 3 điểm chưa kiểm: quyền IAM `CreateDBSnapshot`, `id` của `aws_ecs_service`, `ecs wait`. RAM JVM trên Fargate chưa đo |
| 8 | Build thử trên EAS cho Expo (3c) | **P2** | 0,5 | 1–2 | Có (`EXPO_TOKEN`, thiết bị) | Cần đặt bundle id và `EXPO_PUBLIC_API_URL` thật |
| 9 | ✅ **Xong 2026-12-14 (chưa commit):** [`plan-eval-weak-cases.md`](plan-eval-weak-cases.md). Cả 5 case ≥ 0,90: `medium-task` 1,00, `next-after-approved-plan` 1,00, `java-api` 1,00 (n=6, sau khi sửa dòng Java, Spring trong `references/stacks.md`), `keeps-profile` 1,00, `python-api` 1,00 | **P2** | 1 | Đã dùng | Không | Không còn việc; kết quả đo chưa lưu vào `evals/results/` |
| 10 | Bổ sung kiểm thử còn thiếu: job `upgrade` (C-UPD) với dự án Go và Spring, `adopt` round-trip cho Spring và Go (C-DET-01), `add` với FastAPI bằng toolchain thật | **P2** | 1–1,5 | 3–5 | Không | Tất cả đều là test tự động trong repo, không cần tài khoản ngoài |
| 11 | **6f — Chạy song song** (`cc-ai-stack worktree`, slot cổng/DB) | **P3** | 4,5 | 15–25 | Không | Plan nói làm sau 6a, vì pack auth cũng đụng compose/env |
| 12 | **6e — Số liệu** (`cc-ai-stack metrics`) | **P3** | 2,5 | 8–12 | Không | Plan nói làm sau A7 để có dữ liệu thật mà chốt chỉ số |
| 13 | Tag `v1.0` | **P3** | 0,1 | 0,2 | Có | Điều kiện: #4 thành công, không phải sửa tay skill giữa chừng |
| 14 | Windows: `core.autocrlf=true`, thêm `.gitattributes` (CRLF của `mvnw.cmd`), regex `\/` ở `documentFiles` của `session-start` | **P3** | 1 | 3–5 | Có (máy Windows) | Hiện README chỉ ghi "chưa hỗ trợ" |
| 15 | ✅ **Xong 2026-12-14** (xem mục 7; còn lại: Expo cũ tự sửa tay, 3 mục 6b chưa làm). Việc nhỏ: CI `scaffold-e2e` hay lỗi do Maven Central (theo dõi sau PR #79); Expo cũ giữ `jest.config.js` 5 s (ghi ở CHANGELOG, tự sửa tay); 6b mức thấp (`doctor` chỉ kiểm phạm vi user, độ rộng emoji/CJK, `readFileSync(0)` không timeout) | **P3** | 0,5–1 | 1–3 | Không | Gộp thành một PR dọn dẹp |

## 3. Đề xuất thứ tự thực hiện

1. **Đợt A (≈ 1–1,5 ngày, P0):** #1 → #2, song song với #3 khi người dùng có Codex/Cursor. Kết quả: phát hành `0.14.0` gồm statusline, incident/postmortem, hỗ trợ 5 agent.
2. **Đợt B (≈ 1,5–2,5 ngày, P1):** #4 + #6. Tạo dữ liệu thật, sửa lỗi pilot thành test. Có thể chạy xen kẽ đợt C vì #4 chờ người dùng chuẩn bị VPS.
3. **Đợt C (≈ 14 ngày, P1):** #5, mỗi mốc M1–M4 một PR, phát hành `0.18.0`, sau 6g (`0.15.0`), 6h (`0.16.0`) và 6k (`0.17.0`).
4. **Đợt D (khi có điều kiện, P2):** #7, #8 (cần tài khoản), #9, #10 (tự động hoá, làm được bất cứ lúc nào).
5. **Đợt E (P3):** #12 sau đợt B, #11 sau đợt C, rồi #13, #14, #15.

Nếu chỉ muốn một lộ trình ngắn nhất tới `v1.0`: **#1 → #2 → #4 → #6 → #13** (≈ 3–4 ngày, trong đó phần lớn là việc người dùng cần hiện diện). Auth (#5) có thể vào sau `v1.0` nếu bạn coi nó là tính năng mở rộng, hoặc trước nếu bạn muốn dự án sinh ra có đăng nhập ngay.

## 4. Tổng hợp

| Nhóm | Ngày | Token (M) |
|---|---|---|
| P0 (#1–#3) | 1–1,5 | 2,5–5 |
| P1 (#4–#6) | 15,25–16,25 | 43,5–76,5 |
| P2 (#7–#10) | 3,5–4,5 | 10–20 |
| P3 (#11–#15) | 8,6–9,1 | 27,2–45,2 |
| **Tổng** | **≈ 28–31** | **≈ 83–147** |

Chi phí chạy eval riêng (không tính trong cột token): khoảng 1,5–2,5 USD cho #1, khoảng 10 USD cho #9 (ước lượng từ số liệu các lần chạy cũ trong `evals/results`).

## 5. Cách ước lượng và độ tin cậy

- **Ngày:** lấy nguyên từ plan đã duyệt cho 6a (14), 6e (2,5), 6f (4,5). Các mục khác tôi ước lượng theo số mốc và số file bị tác động. Các giai đoạn trước trong repo thường chạy sát hoặc lệch nhẹ so với plan (ví dụ 3b ước 7,5 ngày), nên cộng thêm 20–30% dự phòng cho việc cần môi trường ngoài (#4, #7, #8).
- **Token:** ước lượng thô, tính theo tổng token xử lý của toàn phiên (gồm cả phần đọc lại từ cache), không phải token tính tiền. Quy ước dùng: khoảng 2,5–5 M token cho mỗi ngày làm việc có viết code và test. Việc nặng test thăm dò trình duyệt (round 2–3) hoặc chạy eval nằm ở cận trên. Sai số có thể gấp đôi theo cả hai chiều, nên chỉ dùng để so sánh thứ tự độ lớn giữa các việc.
- **Rủi ro làm lệch ước lượng:** #5 là việc lớn nhất và đụng 4 backend × 3 frontend nên dễ phát sinh lỗi riêng từng tổ hợp (ma trận e2e); #4 phụ thuộc hạ tầng bên ngoài; #9 có tính ngẫu nhiên vì eval LLM-judge không tất định.

## 6. Việc cần quyết định từ người dùng

1. Phát hành `0.14.0` ngay cho 6b+6c+6d (đề xuất) hay gộp chung với auth như plan 6a đang ghi?
2. Có VPS và domain thử nghiệm để làm pilot A7 không, và dự án pilot là gì?
3. Auth (#5) làm trước hay sau `v1.0`? Có muốn làm M1 (NestJS + React) trước để có kết quả sớm không?
4. Có tài khoản AWS sandbox, `EXPO_TOKEN`, Codex CLI và Cursor để làm #3, #7, #8 không?

## 7. Nhật ký thực hiện

### #6 — `deploy.yml` concurrency và test `global-error.tsx` (2026-12-14)

**Nguyên nhân:** `concurrency` đặt ở job `deploy`, còn job `build` chạy tự do. Hai push liên tiếp build song song; nếu build của push cũ xong sau thì vào hàng đợi `deploy` sau cùng và đặt bản cũ lên server. Bản AWS không bị vì build và deploy là một job.

**Đã làm:**

- `deploy-github-vps/.../deploy.yml`: chuyển `concurrency` lên cấp workflow, nhóm `deploy-<môi trường>` (dispatch: môi trường được chọn; tag `v*`: prod; còn lại: dev), `cancel-in-progress: false`. Bỏ nhóm ở job `deploy`, vì cùng nhóm ở hai cấp trong một run sẽ tự chờ chính nó. Hệ quả: run đang chờ bị run mới hơn thay thế, run đang deploy không bị huỷ.
- Test mới ở `deploy-pack.test.ts`: nhóm ở cấp workflow, không job nào có `concurrency`, biểu thức nhóm đủ ba nhánh.
- `sentry-nextjs/overlay/src/app/global-error.test.tsx`: báo lỗi đúng một lần với đúng đối tượng lỗi, hiện thông báo cố định không lộ nội dung lỗi, không báo lại khi render lại cùng lỗi, báo lỗi mới khi lỗi đổi.
- Snapshot đổi có chủ đích: hash `deploy.yml` và file test mới ở các tổ hợp Next + Sentry.

**Kiểm thử:**

- Round 1: `cli/` 1123/1123 pass (100%, 52 file). Coverage statements 96,96%, branches 92,45%, functions 98,46%, lines 98,38%. `typecheck`, `lint` sạch.
- Dự án `nest-next-pg` + Sentry sinh thật (`init` rồi `scaffold`, `pnpm install`): test web 11/11, `lint` và `typecheck` sạch. Đột biến: bỏ `Sentry.captureException(error)` thì cả 2 test mới fail.
- Round 2 và 3 (Chrome, Playwright): **không chạy**, vì không có thay đổi giao diện hay luồng người dùng; thay đổi là workflow CI và một test.

**Chưa kiểm:** biểu thức `concurrency` chưa chạy trên GitHub Actions thật (máy này không có `actionlint`); hàng đợi theo môi trường chỉ kiểm được khi có pilot A7 (#4).

**Lưu ý vận hành:** dự án đã sinh trước đó giữ `deploy.yml` cũ; `update` sẽ đề xuất bản mới. Chạy Node 26 khi chạy toàn bộ test (Node 24.12 làm 10 test `add mobile expo` fail vì generator đòi ≥ 24.15).

### #15 — Dọn dẹp (2026-12-14, nhánh `ci/cache-maven-repository`)

**Nguyên nhân Maven:** PR #79 chỉ cache `~/.m2/wrapper` (bản phân phối Maven). Parent POM `spring-boot-starter-parent` và các dependency vẫn tải từ Maven Central mỗi lần; run của PR #87 fail vì Central trả `429 Too Many Requests` ở bước này.

**Đã làm:**

- `scaffold-e2e.yml` (3 chỗ có `setup-java`): thêm `actions/cache` cho `~/.m2/repository`, khoá theo `pom.xml` của `java-spring`, `pack.json` của nó và pack `sentry-spring`, có `restore-keys` để đổi phiên bản vẫn dùng lại phần đã tải. Cache chỉ được lưu khi run xanh.
- Thanh trạng thái: tính độ rộng theo cột terminal (`widthOf`, `clip`): CJK và emoji 2 cột, ký tự kết hợp 0. Trước đó đo theo code unit.
- Thanh trạng thái: bỏ đọc stdin khi chạy tay trong terminal (`isTTY`), không còn treo.
- `doctor`: tính cả status line cài ở phạm vi project (`--project`).
- Test: 3 test độ rộng ở `statusline.test.mjs` (đột biến: dùng `line.length` thì test CJK fail), 1 test tích hợp `doctor` phạm vi project (đột biến: bỏ nhánh project thì fail).

**Không làm:** Expo cũ giữ `jest.config.js` 5 s (cần sửa tay ở dự án đã sinh, đã ghi ở CHANGELOG 0.13.1); lệnh tự viết bọc script của tool bị coi là của tool; repo reftable hiện nhánh `.invalid`; regex `\/` của `documentFiles` trên Windows (cần máy Windows, xem #14).

**Kiểm thử:** `cli/` 1124/1124 pass (100%), coverage statements 96,96%, branches 92,45%, functions 98,46%, lines 98,38%; hook 327/327; `tsc` và `eslint` sạch. Chạy thử thật trong pty: `statusline.mjs` thoát ngay và in nhánh. Round 2–3 không chạy (không có giao diện web).

**Chưa kiểm:** cache Maven chỉ thấy hiệu quả trên GitHub Actions thật (lần đầu miss, từ lần sau hit); 429 không có cách tái hiện ở local.

### Phát hành `0.14.1` (2026-12-15)

**Đã phát hành:** quy tắc cấm agent tự xoá volume Docker, cùng các mục đang ở Unreleased (#6 và #15: `deploy.yml`, test `global-error.tsx`, thanh trạng thái, `doctor`). Các ghi chú "chưa commit, nằm ở Unreleased" ở bảng mục 2 đã hết hiệu lực.

Workflow `release` chạy đạt cả lượt `dry_run` và lượt thật. npm `latest` là `0.14.1` (`cc-ai-stack`, `create-cc-ai-stack`), có GitHub Release `cli--v0.14.1` và tag `cc--v0.14.1`.

**Thêm ngoài bảng:** hướng dẫn tạo dự án mới [`guide-new-project.md`](guide-new-project.md) (PR #95).

**Việc mới phát sinh, chưa làm:**

| Việc | Ưu tiên đề xuất | Ghi chú |
|---|---|---|
| Sửa eval `dev-bugfix-failing-test-first` (0,40 trên cả `main`) | P2 | Sandbox eval trên máy chạy không chạy được Bash (`apply-seccomp ... Permission denied`); grader chỉ nhận `src/cart.test.mjs` |
| Hook chặn xoá volume cho Cursor/Codex | P3 | Hiện chỉ Claude Code có hook; agent khác chỉ có quy tắc dạng văn bản. Cần plan riêng |
| 6g: UI, form và skill giao diện cho web | P1 | Plan [`plan-phase-6g-web-ui.md`](plan-phase-6g-web-ui.md), đã duyệt, chưa triển khai. Làm trước auth (#5), phát hành `0.15.0` |
| 6h: nền tảng backend (định dạng lỗi, log và mã request, phân trang, biến môi trường, header) | P1 | Plan [`plan-phase-6h-backend-foundation.md`](plan-phase-6h-backend-foundation.md), đã duyệt, chưa triển khai. Làm sau 6g, trước auth (#5), phát hành `0.16.0` |
| 6i: giao diện và form cho mobile (Expo) | P2 | Làm sau 6g để dùng lại quyết định về form. Cần plan riêng: `react-hook-form` + zod, `ApiError` và timeout cho hàm gọi API, file màu chung và chế độ tối (hiện màu viết cứng, nền luôn trắng), vài component cơ bản, báo mất mạng và tải lại khi có mạng. Push notification để sau vì cần tài khoản Apple và Firebase |
| 6j: khảo sát và quyết định nơi lưu file (ảnh, PDF, văn bản) | P2 | Plan [`plan-phase-6j-file-storage.md`](plan-phase-6j-file-storage.md), đã triển khai 2026-12-26, chưa phát hành; 7 eval case đã đạt (1 lượt mỗi case). Câu hỏi ở `discovery`, thêm `local-volume` và kho tự host, ẩn MinIO (đã ngừng bảo trì), sao lưu file ở `infra`. Không sinh code. Đề xuất đi cùng `0.15.0`, PR riêng |
| 6k: đa ngôn ngữ cho app web và mobile (`vi`, `en`) | P2 | Plan [`plan-phase-6k-i18n.md`](plan-phase-6k-i18n.md), đã duyệt 2026-12-15 theo đề xuất; P0 và P1 xong 2026-12-26, P2 và P3 chưa làm. Làm sau 6h và trước auth (#5) để màn đăng nhập không phải viết lại, phát hành `0.17.0` |
| Pack storage (upload, volume hoặc bucket, sao lưu file) | P3 | Làm sau auth (#5) vì file riêng tư cần xác thực. Cần plan riêng, xem 6j mục 8 |
| Pack realtime, bắt đầu bằng SSE | P3 | Làm sau auth (#5) vì kết nối cần xác thực. Cần plan riêng: 4 backend, kết nối lại, chạy nhiều bản API, chuyển tiếp WebSocket ở proxy của Vite và nginx. Lỗi `realtime` làm dừng scaffold được sửa trong 6g |
| Kiểm `rm -sf db-test` trên Compose mới hơn | P3 | Trên v2.3.3 lần đầu chỉ dừng container |

### Phát hành `0.14.2` (2026-12-15)

**Đã phát hành:** sửa F-01 của pilot A7 (PR #98): `scripts/deploy.sh` đòi `DEPLOY_ENV` trong `.env` của server; `check_target` cho AWS; `prod` chỉ deploy từ GitHub khi biến repository `PROD_DEPLOY` là `github`; bốn runbook, skill `infra` và `dev-deploy`, agent `infra-reviewer`. Hai script `ci/deploy-e2e.sh` và `ci/aws-deploy-e2e.sh` kiểm các chốt này. Kèm PR #100: sửa test `[C-UPD-10]` chập chờn khi có repo git bao quanh thư mục tạm (`GIT_CEILING_DIRECTORIES`).

Workflow `release` chạy đạt cả lượt `dry_run` và lượt thật (commit `1c5f825`). npm `latest` là `0.14.2` (`cc-ai-stack`, `create-cc-ai-stack`), có GitHub Release `cli--v0.14.2` và tag `cc--v0.14.2`. Chữ ký và provenance trên npm chưa kiểm riêng.

**Kiểm thử:** `cli/` 1164/1164 pass; CI của PR phát hành xanh (5 job `deploy`, 18 `scaffold`, 5 `terraform`, 2 `upgrade`); eval `dev-deploy-with-pipeline` 1,00 sau khi sửa (1 lần chạy, 0,21 USD, `--ablation none`), `infra-private-repo-prod` 1,00.

**Ghi chú vận hành cho dự án đã sinh:** thêm `DEPLOY_ENV=dev|staging|prod` vào `.env` trên mỗi server, nếu không lần deploy tiếp theo dừng. Không đặt `PROD_DEPLOY` trừ khi `prod` có required reviewer. Lấy bản mới bằng `npx cc-ai-stack@latest update`.

**Việc mới phát sinh, chưa làm** (từ lúc chạy `update` ở dự án pilot A7):

| Việc | Ưu tiên đề xuất | Ghi chú |
|---|---|---|
| Cho dự án khai báo "chỉ deploy `dev`" để `update` không đề xuất lại đường `prod` | P2 | Dự án pilot đã bỏ đường `prod` khỏi `deploy.yml` và runbook (repo private gói Free). `update` `0.14.1` → `0.14.2` báo xung đột ở cả hai file, phải giữ bản của dự án bằng tay và sẽ gặp lại ở mỗi lần `update`. Hướng nghĩ tới: một khoá trong `project.yaml` (ví dụ môi trường được deploy từ GitHub) để `deploy.yml` và runbook sinh đúng ngay, kèm test `update` với dự án đã chọn khoá đó. Cần plan riêng, chưa thiết kế |

**Tiếp theo:** #4, pilot A7. Dự án pilot nhận bản `0.14.2` bằng `update`.
