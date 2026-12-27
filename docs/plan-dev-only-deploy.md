# Plan: Khai báo môi trường nào được deploy từ GitHub, và file nào dự án tự giữ

- **Trạng thái:** Đã triển khai trên nhánh `feat/pipeline-envs` (2026-12-27), đã merge (PR #135), chưa phát hành. Kết quả ở mục 11
- **Ngày tạo:** 2026-12-27
- **Nguồn:** pilot A7 ([`plan-pilot-a7.md`](plan-pilot-a7.md)); [`remaining-work.md`](remaining-work.md) mục 3; phương án D bị hoãn trong [`plan-deploy-prod-guard.md`](plan-deploy-prod-guard.md)
- **Cỡ task:** **M**, chạm pipeline deploy nên bắt buộc review độc lập
- **Không cần:** server, tài khoản AWS, publish npm

## 1. Mục tiêu

Dự án không deploy `prod` từ GitHub khai báo được điều đó một lần. Sau đó `update` không đề xuất lại đường `prod`, và các file sinh ra không còn hướng dẫn thừa.

**Xong khi:**

1. Khai báo xong, `deploy.yml` không còn trigger tag `v*`, lựa chọn `prod` hay đoạn đọc `PROD_DEPLOY`.
2. Runbook chỉ nói về những đường deploy dự án có.
3. Dự án không khai báo gì nhận file **giống hệt từng byte** so với trước.
4. Dự án đã viết lại hẳn một file có cách bảo `update` đừng ghép vào file đó nữa, mà vẫn biết khi tool có bản mới.

## 2. Hiện trạng (đã kiểm)

### 2.1 Điều tool đang làm

- Manifest đã có `infra.envs`. Nó chỉ đổi danh sách lựa chọn và biến `declared` trong `deploy.yml` (`cli/src/scaffold/templates.ts:28-30`).
- Với `envs: [dev]`, `deploy.yml` vẫn có tag `v*`, `environment=prod` và đoạn `PROD_DEPLOY`. Các đoạn này không chạy tới, nhưng vẫn nằm trong file. Runbook không đọc `envs`.
- `update` ghép 3 chiều với bản tool ghi lần trước (`cli/src/update/plan.ts`). Mẫu không đổi thì không báo gì (`recorded === hashOf(next)`).

### 2.2 Hai tình huống khác nhau

| | Có `prod` không | Ai deploy `prod` | Khai báo được hôm nay |
|---|---|---|---|
| T1 | Không | — | Được một nửa: `envs: [dev]`, file vẫn còn đoạn `prod` |
| T2 (pilot) | Có | Người vận hành chạy tay | **Không**. Bỏ `prod` khỏi `envs` là sai, vì `CLAUDE.md`, `infra.md` và Terraform đều đọc `envs` |

### 2.3 Đo trên bản clone tạm

Đo ngày 2026-12-27 với code `main` (`c7aac5a`) trên bản clone của dự án pilot; "mẫu nháp" là mẫu đã bỏ đường `prod`. Số trong bảng là số đoạn xung đột.

| Dự án | Tình huống | `deploy.yml` | Runbook |
|---|---|---|---|
| Pilot | `0.14.2` → `main` | 0 | 3 (do phần tài khoản DB mới, không phải `prod`) |
| Pilot | Chuyển sang mẫu nháp (một lần) | 3 | 2 |
| Pilot | Bản sau sửa `deploy.yml`, **chưa** khai báo | 3 | — |
| Pilot | Bản sau sửa `deploy.yml`, **đã** khai báo | **2** | — |
| Chỉ xoá tay đường `prod` | Bản sau sửa `deploy.yml`, **chưa** khai báo | 1 | 0 |
| Chỉ xoá tay đường `prod` | Chuyển sang mẫu nháp | 0 | 0 |
| Chỉ xoá tay đường `prod` | Bản sau sửa `deploy.yml`, **đã** khai báo | **0** | 0 |

Dự án "chỉ xoá tay" được giả lập từ bản clone. Dòng runbook của dự án này dùng runbook nguyên bản.

### 2.4 Kết luận

1. Ghi chú "xung đột mỗi lần `update`" chưa đúng: chỉ xung đột khi bản mới sửa đúng đoạn dự án đã sửa. Lần `0.14.1` → `0.14.2` xung đột vì bản đó viết lại đường `prod`.
2. Khai báo môi trường **giải quyết hết** cho dự án chỉ bỏ đường `prod`.
3. Nó **không đủ cho pilot**: `deploy.yml` ở đó đã viết lại (chạy sau `ci`, self-hosted runner, không qua ssh), nên còn xung đột dù mẫu có `prod` hay không. Cần thêm phần B.

## 3. Phương án

| Phương án | Ưu | Nhược | Chọn |
|---|---|---|---|
| A. Thêm `infra.pipelineEnvs` (tuỳ chọn), mẫu sinh theo nó | Đúng cả T1 và T2; `prod` không thể chạy từ GitHub dù ai đó đặt `PROD_DEPLOY` | Thêm trường manifest | **Có** |
| B. Thêm `update.keep`: danh sách file dự án tự giữ | Giải quyết đúng ca của pilot; dùng được cho mọi file | Có thể bỏ lỡ bản vá an toàn, phải báo rõ | **Có** |
| C. Chỉ sửa mẫu theo `infra.envs` | Không đổi schema | Sai với T2: phải khai là không có `prod` | Không |
| D. Tự nhận ra dự án đã xoá đường `prod` | Không phải khai báo | Đoán từ nội dung file người dùng sửa, dễ sai trên file deploy | Không |
| E. Cho mẫu hỗ trợ sẵn self-hosted runner, `workflow_run` | Pilot gần mẫu hơn | Ngoài phạm vi: tool chỉ hỗ trợ server riêng | Không |

A và B độc lập, có thể duyệt riêng.

## 4. Thiết kế

### 4.1 Phần A: `infra.pipelineEnvs`

```yaml
infra:
  target: vps-compose
  envs: [dev, prod]       # các môi trường dự án có
  pipelineEnvs: [dev]     # môi trường deploy.yml được deploy; bỏ trống = mọi môi trường trong envs
```

- **Schema** (`cli/src/manifest/schema.ts`): mảng `IDS.env`, ít nhất 1 phần tử, `optional()`. Mọi phần tử phải có trong `envs`, sai thì báo lỗi nêu tên trường.
- **Một hàm duy nhất** `pipelineEnvs(manifest)` trả về `infra.pipelineEnvs ?? infra.envs`. `DEPLOY_ENVIRONMENTS`, `DEPLOY_DEFAULT_ENV`, `DEPLOY_ENV_WORDS` dùng nó. Thư mục Terraform vẫn theo `envs`.
- **Hai `deploy.yml`** (VPS, AWS): các đoạn `prod` thành placeholder trong `packValues`. Có `prod` thì giá trị bằng đúng văn bản hiện tại, không có thì rỗng:

| Đoạn | Khi pipeline không có `prod` |
|---|---|
| Chú thích đầu file về tag `v*`, required reviewers | Bỏ |
| `tags: ['v*']` | Bỏ |
| Nhánh `startsWith(github.ref, 'refs/tags/v')` trong `concurrency` (chỉ VPS) | Còn `'dev'` |
| `elif ... refs/tags/v* ... environment=prod` | Bỏ |
| Biến `PROD_DEPLOY` và khối kiểm nó | Bỏ |

  Khối `declared` giữ nguyên ở mọi trường hợp: đó là chốt "không bao giờ chuyển hướng sang môi trường khác".

- **Bốn runbook** (vi, en; VPS, AWS): dùng `{{#if}}` với các cờ tính trong `applyTemplates`:

| Cờ | Đúng khi | Điều khiển |
|---|---|---|
| `prodPipeline` | `prod` thuộc `pipelineEnvs` | Mục "Ai deploy được `prod` từ GitHub", câu về tag `v*`, bước bật required reviewers |
| `prodByHand` | `prod` thuộc `envs` | Mục "`prod` bằng tay" |
| `prodOnlyByHand` | `prod` thuộc `envs`, không thuộc `pipelineEnvs` | Một câu: "`prod` của dự án này chỉ deploy bằng tay; tag `v*` không deploy gì" |

  Mục khôi phục có câu trỏ tới "`prod` bằng tay" để lấy lệnh chép file. Khi không có mục đó thì phải ghi lệnh tại chỗ, tránh liên kết chết.

- **`init`:** không thêm câu hỏi. Skill `infra` đã quyết cách deploy `prod`; khi chọn "bằng tay" thì nó ghi `pipelineEnvs`.
- **Plugin và quy tắc agent:** skill `infra` (`references/vps-compose.md`, `aws-ecs.md`), `dev-deploy` (`SKILL.md`, `references/aws-ecs.md`), agent `infra-reviewer`, `cli/assets/agent-rules/en/deploy.md`. `prod` ngoài `pipelineEnvs` thì đi thẳng đường deploy tay, không hỏi `PROD_DEPLOY`.

### 4.2 Phần B: `update.keep`

```yaml
update:
  keep: [.github/workflows/deploy.yml]
```

- Đường dẫn chính xác, tương đối với gốc dự án, không nhận glob. Đường dẫn tuyệt đối hoặc có `..` thì báo lỗi.
- Với file trong danh sách, `update` **không ghi vào file**. Khi mẫu có bản mới:
  1. in một dòng trạng thái mới `kept`: "dự án tự giữ; tool có bản mới";
  2. đặt bản mới vào `.claude-stack/pending/` để so;
  3. ghi nhận bản mới làm gốc (hash và `.claude-stack/base/`), nên lần sau im lặng tới khi mẫu đổi tiếp.
- Mã thoát là 0. Đường dẫn không khớp file nào tool quản lý thì cảnh báo, vì có thể gõ sai.
- Bỏ file khỏi `keep` thì `update` ghép trở lại từ bản mới nhất đã ghi nhận. **Các thay đổi đã lướt qua không được đề xuất lại**, giống như khi người dùng giải quyết xung đột bằng cách giữ bản của mình. Phải ghi rõ trong README.
- `add` dùng chung `planUpdate`. Nó cần sửa file thuộc `keep` (ví dụ `add sentry` sửa `deploy.yml`) thì bản mới cũng vào `pending`, và báo là phải ghép tay thì module mới chạy đủ.

### 4.3 Áp dụng cho pilot (người dùng làm, ở repo pilot)

```yaml
infra: { envs: [dev, prod], pipelineEnvs: [dev] }
update: { keep: [.github/workflows/deploy.yml] }
```

Runbook vẫn ghép bình thường, nên vẫn nhận hướng dẫn mới; lần chuyển đầu có khoảng 2 đoạn xung đột phải xử lý.

**Phát hiện kèm theo:** manifest của pilot có `data.storage: local`, giá trị mà cả `0.14.2` lẫn `main` đều không nhận, nên `update` dừng ngay ở bước đọc manifest. Cần đổi thành `local-volume` và dùng CLI của bản phát hành tới. Khi đó, ngoài runbook, bản cập nhật còn xung đột ở `.env.prod.example`, `ci.yml`, `docker-compose.prod.yml` và `scripts/rollback.sh`, nguồn gốc khác với việc này.

## 5. Ảnh hưởng

| Vùng | File |
|---|---|
| CLI | `manifest/schema.ts`, `scaffold/templates.ts`, `update/plan.ts`, `update/apply.ts`, `commands/{session,update,add}.ts`, `i18n/{en,vi}.json` |
| Mẫu | `deploy-github-vps`, `deploy-github-aws` (`deploy.yml`), bốn `runbook-deploy*.md` |
| Plugin | `infra`, `dev-deploy`, `infra-reviewer`, eval có manifest liên quan |
| Tài liệu | `README.md`, `README.vi.md`, `cli/README.md`, `guide-new-project.md`, `CHANGELOG.md` (Unreleased) |

**Tương thích**

- Không khai báo và `envs` có `prod`: không đổi gì.
- `envs` không có `prod` (T1): lần `update` tới sẽ bỏ đường `prod` khỏi `deploy.yml` và runbook. Đây là thay đổi có chủ đích, đường đó vốn không chạy được.
- CLI cũ từ chối manifest có trường mới, vì schema chặt. Ghi vào CHANGELOG như đã làm với `local-volume`.

## 6. Ma trận test

| ID | Case | Mức | Loại |
|---|---|---|---|
| DO-01 | Không khai báo, `[dev, prod]` và `[dev, staging, prod]`, VPS và AWS: `deploy.yml`, runbook không đổi byte nào | P0 | Snapshot trước khi sửa |
| DO-02 | `pipelineEnvs: [dev]`: YAML hợp lệ, không còn `prod`, `PROD_DEPLOY`, trigger tag | P0 | Unit, VPS và AWS |
| DO-03 | Chạy shell của bước `plan`: push `main` → `dev`; chạy tay `prod` → không deploy, kể cả khi có `PROD_DEPLOY=github` | P0 | Unit, chạy shell thật |
| DO-04 | `envs: [dev]` không khai `pipelineEnvs`: như DO-02, runbook không có mục `prod` | P0 | Unit |
| DO-05 | `[dev, prod]` + `pipelineEnvs: [dev]`: runbook còn "`prod` bằng tay", không còn "Ai deploy được `prod` từ GitHub" | P0 | Unit, vi và en |
| DO-06 | `pipelineEnvs` có môi trường ngoài `envs`, hoặc rỗng: lỗi nêu tên trường | P0 | Unit |
| DO-07 | `envs: [prod]`: giữ hành vi hiện tại (chỉ tag `v*` và chạy tay) | P1 | Unit |
| DO-08 | Terraform vẫn sinh `envs/prod` khi pipeline chỉ có `dev` | P1 | Unit |
| DO-09 | Runbook ở mọi tổ hợp: không còn `{{`, không trỏ tới mục không tồn tại | P1 | Unit |
| DO-10 | Dự án xoá tay đường `prod` rồi khai báo: `update` không xung đột; lần sau mẫu đổi vẫn không xung đột | P0 | Integration (`update-command.test.ts`) |
| DO-11 | `keep`: mẫu đổi thì file không đổi byte nào, có dòng `kept`, có bản trong `pending`, mã thoát 0 | P0 | Integration |
| DO-12 | `keep`: chạy lần hai cùng phiên bản thì im lặng | P0 | Integration |
| DO-13 | Bỏ khỏi `keep`: lần sau ghép bình thường từ gốc mới nhất | P1 | Integration |
| DO-14 | `keep` sai đường dẫn: cảnh báo; tuyệt đối hoặc `..`: lỗi | P1 | Unit |
| DO-15 | `add sentry` khi `deploy.yml` thuộc `keep`: không ghi, báo ghép tay | P1 | Integration |
| DO-16 | `keep` với file đã bị người dùng xoá, hoặc là symlink: giữ cách xử lý hiện tại | P2 | Unit |
| DO-17 | Skill `infra`: repo private, `prod` deploy tay → `docs/infra.md` ghi `pipelineEnvs: [dev]`; manifest chỉ sửa sau khi được duyệt | P1 | Eval `infra-private-repo-prod` |
| DO-18 | `dev-deploy-with-pipeline` không hồi quy | P1 | Eval, so với `main` |

Chụp DO-01 **trước** khi sửa mẫu, nếu không test này không chứng minh được gì.

Round 2 (Chrome) và Round 3 (Playwright) không áp dụng: không đổi giao diện web hay mobile. Thay bằng chạy lại phép đo ở mục 2.3 trên bản clone tạm.

## 7. Các bước

| Mốc | Nội dung | PR |
|---|---|---|
| M1 | Snapshot DO-01; schema, hàm `pipelineEnvs`, hai `deploy.yml`, bốn runbook; DO-02 đến DO-10 | 1 |
| M2 | Skill, agent, quy tắc agent, tài liệu; DO-17, DO-18 (cần duyệt chi phí eval) | 1 |
| M3 | `update.keep`; DO-11 đến DO-16 | 2 |

Mỗi PR có review độc lập. Ghi vào mục Unreleased của `CHANGELOG.md`, không phát hành riêng.

## 8. Rủi ro và cách lùi

| Rủi ro | Giảm nhẹ |
|---|---|
| Làm hỏng `deploy.yml` của dự án đang dùng `prod` từ GitHub | DO-01 so từng byte |
| `keep` che một bản vá an toàn | Luôn in dòng `kept` khi có bản mới, giữ bản mới trong `pending`; README nêu rõ đánh đổi |
| Người dùng hiểu `pipelineEnvs` là danh sách môi trường của dự án | Chú thích trong README, lỗi DO-06 nêu quan hệ với `envs` |
| Hồi quy `dev-deploy-with-pipeline`, đã từng xảy ra khi làm F-01 | DO-18 |

Lùi: revert PR. Dự án đã khai báo phải xoá trường mới khỏi manifest thì CLI cũ mới đọc được.

## 9. Chưa kiểm

- Mẫu nháp ở mục 2.3 mới có cho VPS bản tiếng Việt; chưa thử AWS và runbook tiếng Anh.
- Workflow sinh ra chưa chạy trên GitHub Actions thật.

## 10. Cần bạn quyết định

| # | Câu hỏi | Đề xuất |
|---|---|---|
| Q1 | Làm cả A và B? | **Có**. Chỉ làm A thì pilot vẫn xung đột ở `deploy.yml` |
| Q2 | Tên trường `infra.pipelineEnvs` và `update.keep`? | Giữ hai tên này |
| Q3 | File thuộc `keep` có bản mới: ghi nhận rồi im lặng, hay nhắc ở mọi lần `update`? | Ghi nhận rồi im lặng; nhắc mãi thì người dùng sẽ bỏ qua |
| Q4 | Duyệt chi phí chạy eval DO-17, DO-18? | Có, giới hạn 3 USD |

## 11. Kết quả triển khai (2026-12-27)

Q1–Q3 làm theo cột đề xuất. Q4 được duyệt, eval tốn 1,32 USD. Cả hai phần đi chung một PR vì sửa chung nhiều file.

### 11.1 Đã làm

- **Phần A:** `infra.pipelineEnvs`, hai `deploy.yml`, bốn runbook, skill `infra` và `dev-deploy`, agent `infra-reviewer`, quy tắc agent (en, vi), eval `infra-private-repo-prod`.
- **Phần B:** `update.keep` cho `update` và `add`.
- **Tài liệu:** `README.md`, `README.vi.md`, `cli/README.md`, `guide-new-project.md`, `CHANGELOG.md` (Unreleased).

### 11.2 Khác với thiết kế ban đầu

| Chỗ | Đã làm |
|---|---|
| Skill `infra` ghi `pipelineEnvs` | Trước khi duyệt chỉ ghi vào `docs/infra.md`; sửa manifest ở bước 5, vì skill không được sửa manifest khi chưa duyệt |
| Pipeline không có `dev` | Khi khai báo `pipelineEnvs` không có `dev`, chú thích và runbook không còn nói push lên `main` sẽ deploy `dev` |
| `keep` với `package.json`, khối trong `CLAUDE.md`/`AGENTS.md`, `.claude/settings.json` | Cũng không ghi. Không có bản gốc để ghi nhận, nên lệnh nhắc lại mỗi lần còn khác, không im lặng sau lần đầu |
| `keep` với file bản mới không còn dùng | Không xoá file |
| `.claude-stack/pending/` | Bản mới của file thuộc `keep` được giữ lại qua các lần chạy sau, tới khi có bản mới hơn |
| Đường dẫn trong `keep` | Từ chối thêm `./`, `\` và file trong `.claude-stack/`. `add` cũng cảnh báo đường dẫn lạ |

`docs/ai-rules/deploy.md` (dự án dùng agent khác Claude Code) đổi một câu ở **mọi** dự án, theo mục 4.1. DO-01 chỉ nói về `deploy.yml` và runbook.

### 11.3 Test

| Loại | Kết quả |
|---|---|
| CLI (`vitest`) | 1784/1784 pass (100%) |
| Hook, release (`node --test`) | 328/328 và 36/36 pass; chạy trước lượt sửa theo review, lượt đó không đụng tới hook và script |
| Coverage CLI | 98,24% dòng, 92,09% nhánh |
| `tsc`, `eslint`, `scripts/validate.sh` | Sạch. `gitleaks`, `actionlint`, `shellcheck` không có trên máy nên chưa chạy |
| Round 2, 3 (trình duyệt) | Không áp dụng, không có giao diện |

- DO-01 đến DO-16: đạt.
- DO-17, DO-18: đạt 100%, mỗi case chạy một lần; `dev-deploy-with-pipeline` trên `main` cũng 100%. Sandbox eval trên máy chạy không chạy được Bash, nên DO-18 chỉ kiểm được skill dừng đúng chỗ, không kiểm được các lệnh khảo sát.
- Review độc lập: 5 lỗi Medium, 3 lỗi Low, đã sửa hết. Các lỗi trong code có test tái hiện. Chưa review lại sau khi sửa.
- Đo lại trên bản clone tạm của pilot, trước lượt sửa theo review: `deploy.yml` 0 xung đột và không đổi byte nào, lần chạy thứ hai không nhắc lại. Runbook còn 4 đoạn xung đột ở lần chuyển; `.env.prod.example`, `ci.yml`, `docker-compose.prod.yml`, `scripts/rollback.sh` mỗi file 1 đoạn.

Kết luận 2 ở mục 2.4 chỉ đúng tuỳ cách sửa tay: dự án xoá dở phần chú thích đầu file vẫn có thể gặp 1 xung đột ở lần chuyển.

### 11.4 Chú ý khi vận hành

- Dự án từng deploy `prod` từ GitHub phải tự xoá biến `PROD_DEPLOY` cùng secret và variable của `prod` trên GitHub. Tag hoặc lần chạy tay trên commit cũ vẫn dùng workflow của commit đó.
- CLI `0.14.x` từ chối manifest có `pipelineEnvs` hoặc `update`. Chỉ khai báo sau khi có bản phát hành mới.
- File thuộc `keep` không tự nhận bản vá: phải đọc bản mới trong `.claude-stack/pending/`.
- Workflow sinh ra vẫn chưa chạy trên GitHub Actions thật.
