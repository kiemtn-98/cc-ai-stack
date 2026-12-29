# Plan: Giai đoạn 6e — Số liệu quy trình (thời gian/task, tỉ lệ bug quay lại)

- **Trạng thái:** Đã duyệt 2026-12-14 (Q theo đề xuất, xem mục 7). Chưa triển khai. Pilot A7 đã đóng 2026-12-28: xem lại mục 7 trước khi code
- **Ngày tạo:** 2026-12-14
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 7, giai đoạn 6)
- **Cỡ task:** **M** — lệnh CLI mới chỉ đọc dữ liệu (`gh`, `git`), sửa nhỏ ở skill `backlog`/`dev-bugfix`.
- **Thứ tự trong giai đoạn 6:** 3/4. **Nên làm sau pilot A7**, khi đã có dữ liệu thật để chốt chỉ số nào đáng đo. Plan này để sẵn; xem lại mục 7 sau A7.

## 1. Mục tiêu

Biết quy trình có hiệu quả không, bằng vài con số lấy tự động từ GitHub và git, không cần nhập tay:

```bash
npx cc-ai-stack@latest metrics                 # 90 ngày gần nhất
npx cc-ai-stack@latest metrics --since 2026-10-01 --json
```

```
Task đã xong: 24 (S 10 · M 11 · L 3)
Thời gian chu kỳ (issue "doing" → PR merged), trung vị:  S 0,6 ngày · M 2,1 ngày · L 5,4 ngày
Thời gian review PR (mở → merged), trung vị:            0,4 ngày
Bug mới: 9 · Bug quay lại (regression): 2 / 24 task = 8%
Bug sau deploy (production): 3 · có test tái hiện: 9/9
Sự cố (6c): 1 · postmortem đã duyệt: 1
```

**Xong khi:**

1. Lệnh `metrics` in bảng trên (vi/en) và `--json`; chỉ đọc, không ghi gì vào repo hay GitHub.
2. Quy ước nhãn và liên kết được skill tự áp dụng (3.2), để số liệu đúng mà người dùng không phải nhớ.
3. Thiếu dữ liệu → nói rõ chỉ số nào không tính được và vì sao, không đoán.
4. Unit test với `GhRunner` giả (không mạng), coverage `cli/` giữ mức hiện tại.

**Ngoài phạm vi:** dashboard web, gửi số liệu ra ngoài (không telemetry), GitLab/Jira/Linear (chỉ GitHub), đo token/chi phí AI (Claude Code đã có `/cost`).

## 2. Hiện trạng (đã khảo sát 2026-12-14)

| Chỗ | Hiện trạng | Dùng lại |
|---|---|---|
| `cli/src/backlog/gh.ts` | Mọi lệnh `gh` qua `GhRunner` → test không cần mạng; tạo nhãn, issue | Dùng `GhRunner` cho truy vấn issue/PR |
| `cli/src/backlog/plan.ts` | Nhãn hiện có: size (S/M/L), `risk` | Thêm nhãn `bug`, `regression`, `incident` cùng cơ chế |
| `docs/backlog.md` | Cột `State` (todo/doing/done) | `doing` chỉ ghi trong file → thời điểm bắt đầu lấy từ commit đổi dòng đó, hoặc PR đầu tiên |
| `dev-workflow` | PR có `Closes #12`, nhánh `feat/12-<slug>` | Liên kết issue ↔ PR có sẵn |
| `dev-bugfix` | Ghi loại case bỏ sót vào `.claude/test-checklist.md` kèm `(bug YYYY-MM-DD)` | Đếm bug có test tái hiện |
| Số liệu | Chưa có gì | — |

## 3. Thiết kế

### 3.1 Chỉ số và cách tính

| Chỉ số | Nguồn | Định nghĩa |
|---|---|---|
| Task đã xong theo cỡ | Issue đóng có nhãn size | Đếm trong khoảng thời gian |
| Thời gian chu kỳ | Bắt đầu: commit đầu tiên trên nhánh `feat/<số>-*` (hoặc lúc issue được gán/đổi `doing`); kết thúc: PR có `Closes #<số>` merged | Trung vị + p90 theo cỡ |
| Thời gian review | PR mở → merged | Trung vị |
| Bug | Issue nhãn `bug` | Đếm; tách `production` (nhãn `prod`) |
| Bug quay lại | Issue nhãn `regression` **và** liên kết PR/issue gây ra (`Regressed-by: #<số>` trong thân) | `regression / task đã xong`; liệt kê PR gây ra nhiều nhất |
| Bug có test tái hiện | PR sửa bug (`Fixes #<số>` của issue `bug`) có đổi file test | Tỉ lệ |
| Sự cố / postmortem | `docs/incidents/`, `docs/postmortems/` (6c) | Đếm; trạng thái |

### 3.2 Quy ước được skill tự áp dụng

- `backlog`: tạo sẵn nhãn `bug`, `regression`, `prod`, `incident` khi `sync` (như `risk`).
- `dev-bugfix`: khi tạo/ghi issue cho bug, gợi ý nhãn; nếu nguyên nhân là thay đổi trước đó (bước 1 "read git history") → thêm nhãn `regression` và dòng `Regressed-by: #<PR>`; PR sửa dùng `Fixes #<số>`.
- `postmortem` (6c): việc cần làm gắn nhãn `incident`.
- Không bắt buộc: thiếu quy ước thì chỉ số tương ứng hiện "không đủ dữ liệu".

### 3.3 CLI

| File | Việc |
|---|---|
| `cli/src/commands/metrics.ts` (mới) | Đọc cờ `--since`, `--until`, `--json`, `--repo` |
| `cli/src/metrics/collect.ts` (mới) | `gh issue list --json …`, `gh pr list --state merged --json …` (phân trang, giới hạn 1000), `git log` nhánh; một lần gọi mỗi loại |
| `cli/src/metrics/compute.ts` (mới) | Hàm thuần: dữ liệu → chỉ số (dễ test) |
| `cli/src/metrics/format.ts` (mới) | Bảng vi/en, JSON |
| `cli/src/backlog/plan.ts` | Thêm nhãn mặc định |
| `cli/src/index.ts`, i18n | Đăng ký lệnh, khoá mới |
| Skill `backlog`, `dev-bugfix`, `next` | Quy ước 3.2; `next` gợi ý `metrics` sau mỗi đợt deploy (không bắt buộc) |

## 4. Mốc và ước lượng

| Bước | Việc | Ước lượng |
|---|---|---|
| 1 | Sau A7: xem dữ liệu pilot, chốt chỉ số (mục 7) | 0,25 ngày |
| 2 | `compute.ts` + test với dữ liệu mẫu (gồm ca thiếu dữ liệu) | 0,75 ngày |
| 3 | `collect.ts` với `GhRunner`, `metrics.ts`, `format.ts`, i18n | 0,75 ngày |
| 4 | Quy ước nhãn trong `backlog`/`dev-bugfix`, eval, README, CHANGELOG | 0,5 ngày |
| 5 | Chạy thật trên repo pilot + repo `cc-ai-stack`; review | 0,25 ngày |

Tổng ≈ **2,5 ngày**, một PR.

## 5. Kiểm thử

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-MET-01 | Dữ liệu mẫu đủ: 3 cỡ, PR liên kết | A1 | Trung vị/p90 đúng (tính tay) |
| C-MET-02 | PR không có `Closes #` | A1 | Không tính vào chu kỳ; báo số PR bị bỏ |
| C-MET-03 | Không có nhãn `regression` nào trong repo | A1 | "Không đủ dữ liệu", không in 0% |
| C-MET-04 | Khoảng `--since/--until`, múi giờ | A1 | Biên đúng (bao gồm/không) |
| C-MET-05 | `gh` không có / chưa đăng nhập | A2 | Thông báo rõ, gợi ý `gh auth login` ở terminal riêng, exit ≠ 0 |
| C-MET-06 | Repo > 1000 issue | A1 | Phân trang hoặc cảnh báo cắt |
| C-MET-07 | `--json` | A1 | Schema ổn định (snapshot) |
| C-MET-08 | vi/en | A1 | Parity |
| C-MET-09 | Lệnh không ghi gì | A2 | `git status` sạch, không gọi `gh` dạng ghi (kiểm qua `GhRunner` giả) |
| C-MET-10 | Eval: bug do PR trước gây ra | A6 | `dev-bugfix` đề xuất nhãn `regression` + `Regressed-by` |

Round 2–3: không áp dụng (không giao diện). Thay bằng chạy thật C-MET trên repo pilot, ghi kết quả vào mục 8.

## 6. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Số liệu sai vì quy ước không được theo | Báo rõ phần thiếu (C-MET-02/03), skill tự áp quy ước |
| Bị dùng để đánh giá cá nhân | Không có chỉ số theo người; README ghi rõ mục đích là cải tiến quy trình |
| Giới hạn API GitHub | Một lần gọi mỗi loại, giới hạn số mục, không chạy nền |

## 7. Quyết định (đã chốt 2026-12-14, xem lại sau A7)

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Thời điểm bắt đầu task | Commit đầu tiên trên nhánh `feat/<số>-*` (khách quan hơn cột `State`) |
| Q2 | Cách đánh dấu bug quay lại | Nhãn `regression` + `Regressed-by: #<PR>` do `dev-bugfix` đề xuất |
| Q3 | Có chỉ số theo người không? | **Không** |
| Q4 | Chỉ GitHub hay cả GitLab? | **Chỉ GitHub** (T1 hiện tại) |

Còn mở: không. Khi pilot A7 xong, xem lại bảng chỉ số ở mục 3.1 với dữ liệu thật trước khi triển khai (bước 1 của mục 4).

## 8. Kết quả triển khai

_Chưa triển khai._
