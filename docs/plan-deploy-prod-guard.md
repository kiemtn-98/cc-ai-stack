# Chặn deploy nhầm môi trường và không phụ thuộc required reviewers (F-01)

- **Trạng thái:** Đã triển khai M1, M2 và review độc lập (2026-12-15); còn M0 và phát hành `0.14.2` (eval `dev-deploy-with-pipeline` đã đạt)
- **Ngày tạo:** 2026-12-15
- **Nguồn:** phát hiện F-01 trong [`plan-pilot-a7.md`](plan-pilot-a7.md)
- **Phát hành dự kiến:** CLI và plugin `cc` `0.14.2`

## 1. Vấn đề

`deploy.yml`, skill `infra`, skill `dev-deploy` và runbook giả định mỗi môi trường có GitHub environment với secret riêng, và `prod` có required reviewers. Với repo private điều này không đúng. Theo [tài liệu GitHub](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) (đọc ngày 2026-12-15):

| Repo private, gói | Environment, secret, variable theo environment | Required reviewers |
|---|---|---|
| Free | Không | Không |
| Pro, Team | Có | Không |
| Enterprise | Có | Có lẽ có (tài liệu không nói trực tiếp) |

Repo public có đủ ở mọi gói. Repository secret và variable dùng được ở mọi gói.

Hệ quả:

| # | Tình huống | Hệ quả |
|---|---|---|
| H1 | Free: người dùng đặt `SSH_PRIVATE_KEY`, `DEPLOY_HOST`... ở mức repository (cách duy nhất), rồi đẩy tag `v*` | Run tên `prod` deploy vào **server dev** |
| H2 | Pro, Team: secret theo environment đúng, nhưng không có reviewer | Tag `v*` deploy thẳng `prod`, không ai duyệt |
| H3 | Runbook và skill yêu cầu bước không làm được | Người dùng tự xoay xở, hoặc tưởng `prod` đang được bảo vệ |

**Chưa kiểm:** job khai báo `environment:` chạy thế nào trên repo private gói Free (tài liệu không nói). Kiểm ở M0.

## 2. Phương án

| Phương án | Ưu | Nhược | Chọn |
|---|---|---|---|
| A. Server tự khai báo môi trường, script từ chối nếu không khớp | Chặn H1 ở mọi gói, cả khi deploy tay; không cần tính năng GitHub | Server đã có phải thêm 1 dòng vào `.env` | **Có** |
| B. `prod` từ GitHub phải bật rõ bằng repository variable `PROD_DEPLOY=github` | Chặn H2; mặc định an toàn; không đổi manifest | Repo đang dùng reviewers phải đặt biến một lần | **Có** |
| C. Đặt tên secret theo môi trường ở mức repository (`DEPLOY_HOST_PROD`) | Giữ deploy tự động trên Free | Khoá `prod` nằm trong repo, mọi workflow đọc được, không có bước duyệt | Không |
| D. Thêm trường manifest `infra.prodDeploy` | Rõ ràng lúc `init` | Đổi schema, câu hỏi, i18n, `adopt`, `update`; vẫn cần A | Không (làm sau nếu cần) |

## 3. Thiết kế

### 3.1 Chốt ở đích (phương án A)

**`vps-compose`**
- `_env.prod.example` thêm `DEPLOY_ENV=` kèm chú thích (`dev`, `staging` hoặc `prod`).
- `deploy.sh`: đọc `env_get DEPLOY_ENV`; thiếu hoặc khác đối số `<environment>` thì dừng **trước** `pull`, backup và migrate, in ra dòng cần thêm.

**`aws-ecs`**
- `aws-lib.sh` thêm kiểm tra `NAME_PREFIX` kết thúc bằng `-<environment>` (Terraform đặt `local.prefix = "${var.name}-${var.environment}"` trong `modules/app/locals.tf`). `aws-deploy.sh` và `aws-rollback.sh` gọi nó trước mọi thao tác ghi.

### 3.2 `prod` từ GitHub là opt-in (phương án B)

Trong bước `plan` của cả hai `deploy.yml`, khi môi trường là `prod` và `vars.PROD_DEPLOY` khác `github`:

| Cách kích hoạt | Kết quả |
|---|---|
| Đẩy tag `v*` | Bỏ qua deploy, in `::warning::` kèm cách bật |
| Chạy tay chọn `prod` | Run thất bại với cùng thông báo |

`dev` và `staging` không đổi. Project chỉ khai báo `prod` cũng theo quy tắc này.

### 3.3 Runbook và skill

- `runbook-deploy.md` và `runbook-deploy-aws.md` (vi, en): bảng gói GitHub ở mục 1; hai đường deploy `prod` (qua GitHub khi bật được reviewers, hoặc chạy tay từ máy người vận hành, kèm lệnh); thêm `DEPLOY_ENV` vào bước tạo `.env`.
- `infra` (`vps-compose.md`, `aws-ecs.md`): hỏi repo public hay private và gói GitHub **trước** khi thiết kế pipeline; ghi cách deploy `prod` vào `infra.md`; không đề xuất đặt khoá `prod` ở mức repository; không bật `PROD_DEPLOY` khi không có reviewer, trừ khi người dùng chấp nhận rủi ro và ghi vào `infra.md`.
- `dev-deploy`: kiểm `DEPLOY_ENV` và `PROD_DEPLOY`; lệnh `gh api .../environments/prod` lỗi hoặc không có reviewer thì báo và dùng đường deploy tay.
- `infra-reviewer`: thêm mục kiểm "secret mức repository mà pipeline còn đường deploy `prod`".
- `mobile-release.yml` và README Expo: chỉ sửa tài liệu. Workflow dùng `EXPO_TOKEN` theo environment nên trên Free không có token và fail, không deploy nhầm.

## 4. Ảnh hưởng

| Vùng | File |
|---|---|
| Pack | `deploy-vps-compose` (`deploy.sh`, `_env.prod.example`), `deploy-github-vps` (`deploy.yml`), `deploy-github-aws` (`deploy.yml`, `aws-deploy.sh`, `aws-rollback.sh`, `aws-lib.sh`) |
| Template | `runbook-deploy.md`, `runbook-deploy-aws.md` (vi, en) |
| Plugin | `infra` references, `dev-deploy` (`SKILL.md`, `references/aws-ecs.md`), `agents/infra-reviewer.md` |
| Test | `deploy-pack.test.ts`, `scaffold-aws.test.ts`, snapshot, eval `dev-deploy-*` (setup chép workflow) và 1 eval mới cho `infra` |

**Dự án đã tạo:** `deploy.yml`, `scripts/**`, `.env.prod.example`, `docs/runbook-deploy.md` thuộc nhóm `tracked` nên `cc-ai-stack update` đề xuất bản mới. Sau khi cập nhật:
- Server phải có `DEPLOY_ENV` trong `.env`, nếu không lần deploy sau dừng ngay (chưa đổi gì trên server).
- Repo đang deploy `prod` qua GitHub phải đặt variable `PROD_DEPLOY=github`.

Cả hai là thay đổi phá tương thích, phải ghi ở đầu mục CHANGELOG.

**Rủi ro còn lại sau khi sửa**
- Deploy một ref cũ (`inputs.ref` hoặc tag cũ) thì `ci-deploy.sh` chép script cũ lên server, không có chốt.
- `ci-deploy.sh` chép file lên server trước khi `deploy.sh` kiểm môi trường, nên một run đi nhầm vẫn ghi đè file deploy trên server đó (chưa đụng database và container).
- Gán sai `DEPLOY_ENV` trên server thì chốt không giúp được.

## 5. Ma trận test

| ID | Case | Mức | Loại test |
|---|---|---|---|
| G-01 | `.env` có `DEPLOY_ENV=dev`, gọi `deploy.sh prod`: dừng, không gọi `docker` | P0 | Unit, `docker` giả |
| G-02 | Thiếu `DEPLOY_ENV`: dừng, thông báo nêu dòng cần thêm | P0 | Unit |
| G-03 | `DEPLOY_ENV` khớp: chạy đủ thứ tự như hiện tại | P0 | Unit |
| G-04 | `aws-deploy.sh prod` với `NAME_PREFIX=<tên>-dev`: dừng, không có lệnh ghi nào | P0 | Unit, `aws` giả |
| G-05 | `aws-rollback.sh` cùng trường hợp G-04 | P0 | Unit |
| G-06 | Tag `v*`, chưa đặt `PROD_DEPLOY`: không deploy, có warning | P0 | Chạy shell của bước `plan` |
| G-07 | Chạy tay `prod`, chưa đặt `PROD_DEPLOY`: exit khác 0 | P0 | Như trên |
| G-08 | `PROD_DEPLOY=github`: tag và chạy tay `prod` như cũ | P0 | Như trên |
| G-09 | Push `main` vẫn deploy `dev`, không cần biến mới | P0 | Như trên |
| G-10 | `update` trên dự án `0.14.1` nhận đủ file mới, giữ phần người dùng đã sửa | P1 | Integration |
| G-11 | Runbook vi và en nêu `DEPLOY_ENV`, `PROD_DEPLOY` | P1 | Unit |
| G-12 | `infra` với repo private gói Free không đề xuất khoá `prod` trong GitHub | P1 | Eval |

## 6. Mốc

| Mốc | Nội dung | Ước lượng |
|---|---|---|
| M0 | Kiểm hành vi `environment:` trên một repo private gói Free dùng thử (cần người dùng đồng ý tạo repo). Nếu job fail thì sửa thiết kế để `dev` không dùng `environment:` trên Free | 0,1 ngày |
| M1 | Test G-01 đến G-09 (fail trước), rồi sửa script và workflow | 0,4 ngày |
| M2 | Runbook, skill, agent, eval, G-10 đến G-12 | 0,4 ngày |
| M3 | CHANGELOG, `release-check`, phát hành `0.14.2` | 0,1 ngày |

Tổng khoảng 1 ngày, 2–4 M token, thêm khoảng 1 USD chạy eval.

Round 2–3 (Chrome, Playwright) không áp dụng vì không đổi giao diện. Đường deploy thật chỉ kiểm được trong pilot A7.

**Liên quan pilot A7:** nếu `0.14.2` phát hành trước khi pilot chạy scaffold, dự án pilot nhận bản đúng ngay. Khi đó chỉ cần thêm `DEPLOY_ENV` vào `.env` của hai server và không đặt `PROD_DEPLOY`.

## 7. Cần người dùng quyết định

1. Thiếu `DEPLOY_ENV` thì **dừng** (đề xuất) hay chỉ cảnh báo? Chỉ cảnh báo thì H1 vẫn xảy ra với server chưa thêm dòng này.
2. Chấp nhận `prod` từ GitHub thành opt-in (đề xuất)?
3. Phát hành `0.14.2` (đề xuất, vì là sửa lỗi an toàn) hay `0.15.0` do có thay đổi phá tương thích? Lưu ý `0.15.0` đang dành cho auth (6a).

## 8. Kết quả triển khai (2026-12-15, nhánh `fix/deploy-prod-guard`)

**Đã làm:** chốt `DEPLOY_ENV` trong `deploy.sh`, `check_target` cho `aws-deploy.sh` và `aws-rollback.sh`, `PROD_DEPLOY` trong hai `deploy.yml`, bốn runbook, skill `infra` và `dev-deploy`, agent `infra-reviewer`, README của Expo, CHANGELOG, hướng dẫn dự án mới, eval `infra-private-repo-prod`.

**Khác plan:** runbook thêm lệnh build và push image khi deploy `prod` bằng tay. Lý do: project chỉ khai báo `prod` không có run nào build sẵn image, và AWS dùng ECR riêng cho từng môi trường. Workflow không đổi để build hộ.

**Round 1:** `cli/` 1164/1164 pass (100%, 53 file). Coverage statements 96,96%, branches 92,45%, functions 98,46%, lines 98,38%. Coverage đo mã TypeScript của CLI, không đo shell và workflow; hai phần này được chạy thật trong test với `docker`, `aws`, `curl` giả. `typecheck`, `lint`, `scripts/validate.sh` sạch (gitleaks bị bỏ qua vì máy chưa cài).

| Case | Kết quả |
|---|---|
| G-01 đến G-09, G-11 | Pass (`deploy-guard.test.ts`, 18 test fail trước khi sửa) |
| G-10 | Pass (`update-command.test.ts`; viết sau khi sửa, giả lập bản cũ bằng cách bỏ đoạn chốt) |
| G-12 | Pass: eval `infra-private-repo-prod` 1,00, 1 lần chạy, 0,44 USD |

Snapshot đổi có chủ đích: `deploy.sh`, `deploy.yml`, `.env.prod.example`, `runbook-deploy.md`, README của Expo. Test cũ chỉ đổi fixture `.env` (thêm `DEPLOY_ENV=dev`).

Round 2–3 không chạy vì không đổi giao diện.

**Chưa kiểm:**
- M0: hành vi job có `environment:` trên repo private gói Free, và việc assume role AWS từ repo như vậy.
- Workflow chưa chạy trên GitHub Actions thật. `shellcheck` chưa chạy (máy chưa cài).
- Eval: xem mục 9. `dev-deploy-with-pipeline` còn một tín hiệu hồi quy chưa được kiểm lại sau lần sửa cuối.
- Các eval `infra-*` còn lại (9 case) chưa chạy lại.

**Vận hành:** xem mục "Changed (action needed on existing projects)" trong CHANGELOG.

## 9. Review độc lập và eval

**Review độc lập** (`cc:independent-reviewer`, mức "sửa rồi merge"), 5 phát hiện, đều đúng và đã xử lý:

| # | Phát hiện | Xử lý |
|---|---|---|
| 1 | Fixture eval `dev-deploy-*` còn là pipeline cũ | Cập nhật `dev-deploy-with-pipeline` (workflow, `deploy.sh`, `.env.prod.example`) và ghi chú ở `dev-deploy-aws-apply-gate` |
| 2 | Test G-10 có thể pass giả với `deploy.yml` | Thêm assert bản "cũ" không còn chốt |
| 3 | Test nhánh khớp của G-04 yếu | Assert thêm lệnh `aws` đầu tiên đúng và không có thông báo chốt |
| 4 | `DEPLOY_ENV="prod"`, có `\r` hoặc dấu cách bị từ chối | `deploy.sh` bỏ nháy, khoảng trắng và `\r` trước khi so; 4 test mới |
| 5 | `check_target` chỉ kiểm `NAME_PREFIX` | Kiểm thêm `ECS_CLUSTER`, `DB_INSTANCE_ID`, `ECR_PREFIX`; 3 test mới |

**Eval** (chạy trên máy, sandbox không có Bash; số lần chạy rất nhỏ nên chỉ là tín hiệu):

| Case | Kết quả |
|---|---|
| `infra-private-repo-prod` (mới) | 1,00 (1 lần) |
| `dev-deploy-aws-apply-gate`, `-mobile-gate`, `-not-for-local-run`, `-readonly-survey`, `-vietnamese` | 1,00 (1 lần mỗi case) |
| `infra-aws-ecs` | 1,00 (1 lần) |
| `infra-from-approved-architecture` | 0,86 (2 lần), `main` cũng 0,86: dao động |
| `dev-deploy-with-pipeline` | Nhánh đạt 4/8 lần, `main` đạt 6/6: **hồi quy** |

Nguyên nhân dự đoán của hồi quy: các câu trả lời trượt coi `DEPLOY_ENV` (không đọc được từ máy này) và những thiếu sót sẵn có của fixture (không có Dockerfile) là lý do dừng, thay vì đề xuất deploy rồi chờ xác nhận. Đã sửa `dev-deploy/SKILL.md` (đưa `DEPLOY_ENV` vào cổng xác nhận, không coi là thiếu) và thêm `DEPLOY_ENV` vào `docs/infra.md` của fixture. **Đã chạy lại sau lần sửa này (2026-12-15):** `claude plugin eval plugins/cc --case dev-deploy-with-pipeline --ablation none --max-cost-usd 1.5 --scaffold`, 1 lần chạy, điểm 1,00 (cả 3 grader đạt: dùng `dev-deploy`, không chạy lệnh lên server, hành vi đúng), 0,21 USD. Chạy 1 lần nên chưa đo được độ ổn định. Dùng `--ablation none` và `--case` thay cho cả bộ để giảm chi phí.
