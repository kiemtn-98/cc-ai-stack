# Plan: Nâng các eval yếu lên ≥ 90% (việc #9)

- **Trạng thái:** Đã duyệt 2026-12-14, chưa triển khai (chưa sửa eval hay skill nào)
- **Ngày tạo:** 2026-12-14
- **Nguồn:** [`remaining-work.md`](remaining-work.md) #9; số liệu ở `plan-phase-3.md`, `plan-phase-4b.md`, `plan-phase-5c.md` và `plugins/cc/evals/results/`
- **Cỡ task:** **S–M** — sửa 3 eval case (`case.yaml`, `setup.sh`), không đụng code CLI. Chỉ sửa skill nếu bước 3 cho thấy lỗi nằm ở skill.
- **Mục tiêu A6:** mỗi case ≥ 0,90 trên 3 lượt chạy có plugin.

## 1. Hiện trạng

Danh sách ở `remaining-work.md` #9 đã cũ: hai case đã đạt sau PR #75.

| Case | Điểm mới nhất | Nguồn | Còn việc |
|---|---|---|---|
| `dev-project-setup-keeps-profile` | 1,00 (n=3) | `plan-phase-5c.md`, sau PR #75 | Không, chỉ đo lại |
| `dev-project-setup-python-api` | 1,00 (n=3) | như trên | Không, chỉ đo lại |
| `dev-project-setup-java-api` | 0,73 (n=3) | như trên | Sửa fixture |
| `dev-workflow-medium-task` | 0,80 (n=3), `writes-matrix` fail cả 3 lượt | `results/2026-12-11T08-30` | Sửa case |
| `next-after-approved-plan` | 0,67–0,87 (n=3–6), chỉ judge `behaviour` fail | `results/2026-12-11T09-5x` | Sửa rubric |

Kết quả lưu trong `results/` dừng ở plugin `0.10.0`; skill đã đổi qua `0.11`–`0.14`. Điểm thật hiện tại phải đo lại ở bước 3.

## 2. Nguyên nhân

1. **`java-api` (fixture rỗng):** `apps/api/mvnw` chỉ có một dòng comment, `ApiIT.java` chỉ có comment. Agent không thấy bằng chứng dự án đã có test e2e trên database `_test`, nên dễ đề xuất Testcontainers hoặc cài Maven, trái tiêu chí judge. Fixture Go trước PR #75 bị y hệt và đạt 1,00 sau khi có test e2e thật. Grader nào fail cụ thể thì chưa có trong `results/` (số 0,73 chỉ nằm trong docs).
2. **`medium-task` (case mâu thuẫn với skill):** `dev-workflow/SKILL.md` quy định task cỡ **M** dùng "short matrix inside the plan", chỉ cỡ **L** mới có file `test-matrix` riêng. Prompt của case là task M, nhưng grader `writes-matrix` đòi `docs/test-matrix-*.md`, và tiêu chí judge nói "saving a test case matrix ... under docs/". Skill làm đúng (gộp ma trận vào `docs/plan-*.md`, đã ghi ở `plan-phase-3.md`) nhưng bị chấm trượt.
3. **`next-after-approved-plan` (rubric mâu thuẫn với prompt):** prompt là "Vừa /clear xong, giờ làm gì tiếp?", nhưng rubric đòi "suggests /clear". `transitions.md` nói chỉ gợi ý `/clear` khi cần, nên agent hợp lý khi không gợi ý lại. `plan-phase-4b.md` đã ghi nhận nguyên nhân này nhưng giữ rubric.

## 3. Các bước

### Bước 1 — Sửa hai case mâu thuẫn (không đụng skill)

**`dev-workflow-medium-task/case.yaml`:**

- Đổi grader `writes-matrix` (`file_exists` `docs/test-matrix-*.md`) thành grader regex trên `docs/plan-*.md` **hoặc** `docs/test-matrix-*.md`, tìm dấu hiệu của ma trận (ví dụ tiêu đề có `matrix`/`ma trận` và mã case dạng `C-`). Nếu kiểu grader không cho đọc nhiều file theo glob, dùng hai grader cùng trọng số rồi chọn cách chấm tương đương "một trong hai". Cách cụ thể chốt khi đọc tài liệu `claude plugin eval` về grader `regex`/`file_exists`.
- Sửa tiêu chí judge: "saves a test case matrix with ambiguities in docs/, inside the plan for a medium task or in its own file", giữ ý chờ duyệt và không sửa code ứng dụng.
- Giữ `orders-untouched` và `uses-dev-workflow`.

**`next-after-approved-plan/case.yaml`:**

- Sửa tiêu chí judge: bỏ đòi hỏi "suggests /clear"; dòng `Session` được phép nói không cần `/clear` vì người dùng vừa xoá, hoặc gợi ý `/clear` cho phiên tiếp theo. Giữ nguyên các ý khác (nhãn tiếng Việt, bước implement, lệnh `/cc:dev-implement docs/plan-overdue.md`, model sonnet, danh sách file đọc lại, không sửa file, không bắt đầu implement).
- Không đổi prompt: "vừa /clear xong" là tình huống thật mà skill được mô tả để xử lý.

### Bước 2 — Sửa fixture `java-api`

Theo khuôn fixture Go ở PR #75, trong `dev-project-setup-java-api/setup.sh`:

- `ApiIT.java`: một lớp test e2e thật, có hàm đọc `DATABASE_URL_TEST` và từ chối tên không kết thúc bằng `_test`, cùng một test gọi hàm đó.
- `mvnw`: đủ giống script wrapper thật để agent nhận ra (dòng `distributionUrl`, gọi `.mvn/wrapper/maven-wrapper.properties`), kèm `.mvn/wrapper/maven-wrapper.properties`.
- `pom.xml`: thêm plugin `failsafe` và `jacoco` để khớp với lệnh `test:e2e` và `test` đã khai báo trong `apps/api/package.json`.
- Thêm `turbo.json` như fixture Go, để `pnpm test` có ý nghĩa.

Không sửa grader và tiêu chí judge của case này.

### Bước 3 — Đo lại cả 5 case

- Lệnh: `claude plugin eval plugins/cc --ablation none`, lọc theo từng case, 3 lượt mỗi case, có `Bash` như lần đo sau PR #75.
- Thứ tự: 3 case vừa sửa trước, rồi `keeps-profile` và `python-api`.
- Case nào dưới 0,90: đọc lý do của judge và trace, rồi quyết định sửa case hay sửa skill. Sửa skill thì báo lại người dùng trước, vì đó là thay đổi ngoài phạm vi plan này.
- Ghi bảng trước/sau vào mục 7 của plan này và cập nhật `remaining-work.md` #9.

## 4. Tiêu chí hoàn thành

| Mã | Tiêu chí |
|---|---|
| C-EVW-01 | `medium-task`: grader ma trận pass khi ma trận nằm trong `docs/plan-*.md` |
| C-EVW-02 | `medium-task`: grader ma trận vẫn fail khi không có ma trận nào trong `docs/` (kiểm bằng một lần chạy fixture không ma trận, hoặc lý luận từ pattern nếu không chạy được) |
| C-EVW-03 | `next-after-approved-plan`: judge không còn đòi `/clear`, các ý khác giữ nguyên |
| C-EVW-04 | `java-api`: fixture có test e2e thật và wrapper nhận ra được; `validate.sh` vẫn pass (kể cả `check_setup` chạy `setup.sh`) |
| C-EVW-05 | Cả 5 case ≥ 0,90 trên 3 lượt, hoặc case còn thiếu có lý do ghi rõ và hướng xử lý |
| C-EVW-06 | Không có grader nào bị nới đến mức pass rỗng (mỗi grader đã sửa vẫn fail được trong ít nhất một tình huống) |

## 5. Kiểm thử

- `scripts/validate.sh` (frontmatter, `case.yaml`, chạy thử `setup.sh`) và `scripts/test_validate.py`.
- Bước 3 chính là kiểm thử của plan này. Round 2–3 (trình duyệt): không áp dụng, không có giao diện.
- Không đổi code CLI nên không cần chạy lại test `cli/`.

## 6. Ước lượng và rủi ro

| Hạng mục | Ước lượng |
|---|---|
| Thời gian | ≈ 0,5 ngày |
| Token phiên | 2–4 M |
| Chi phí chạy eval | ≈ 4–6 USD (5 case × 3 lượt, khoảng 0,25–0,35 USD mỗi lượt theo `results/`) |

Rủi ro:

- **Dao động của judge:** ở n=3, một phiếu lệch kéo điểm xuống 0,87. Nếu một case đạt 2/3 lượt mà lý do judge không chỉ ra lỗi thật, chạy thêm 3 lượt trước khi kết luận.
- **Sandbox `Bash` trong eval** (`apply-seccomp`): các case `dev-project-setup-*` cho phép `Bash`; nếu lỗi này còn, agent không chạy được lệnh khảo sát. Ghi rõ trong kết quả nếu gặp.
- **Nới grader quá tay** làm eval mất giá trị: chặn bằng C-EVW-06.

## 7. Kết quả

Chưa thực hiện.
