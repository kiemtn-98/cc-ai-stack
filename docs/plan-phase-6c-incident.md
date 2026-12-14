# Plan: Giai đoạn 6c — Skill `incident` và `postmortem`

- **Trạng thái:** Đã duyệt 2026-12-14 (Q theo đề xuất, xem mục 7). Chưa triển khai
- **Ngày tạo:** 2026-12-14
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 7, giai đoạn 6)
- **Cỡ task:** **M** — chỉ thêm skill, template và eval; không đụng code CLI. Chạm thao tác production (rollback) nên có review độc lập.
- **Thứ tự trong giai đoạn 6:** 1/4 (rẻ, có ích ngay). Làm cùng hoặc ngay sau 6b.

## 1. Mục tiêu

Khi production gặp sự cố, AI dẫn người dùng qua một quy trình bình tĩnh: khoanh vùng → giảm thiệt hại → khôi phục → ghi lại. Mọi bài học biến thành test hoặc task, để sự cố cùng loại không lặp lại.

```
"production đang lỗi 500 khi đăng nhập"     → /cc:incident
"viết postmortem cho sự cố hôm qua"          → /cc:postmortem
```

**Xong khi:**

1. Skill `incident`: hỏi/thu thập triệu chứng, mức độ, thời điểm bắt đầu; khảo sát **chỉ đọc** (log, healthcheck, deploy gần nhất, `git log` giữa bản đang chạy và bản trước); đề xuất cách giảm thiệt hại (rollback theo `dev-deploy`, tắt tính năng, scale); **không** làm gì trên production khi chưa được xác nhận từng bước; ghi dòng thời gian vào `docs/incidents/<YYYY-MM-DD>-<slug>.md` trong lúc xử lý.
2. Skill `postmortem`: từ file incident (hoặc mô tả của người dùng) viết postmortem không đổ lỗi: tác động, dòng thời gian, nguyên nhân gốc (5 why), điều gì giúp/cản, việc cần làm có chủ và hạn. Mỗi việc cần làm → một dòng backlog (`backlog`) hoặc một test tái hiện (`dev-bugfix`); loại lỗi bị bỏ sót → `.claude/test-checklist.md`.
3. Template vi/en, `transitions.md`, eval (≥ 3 mỗi skill), README, CHANGELOG; phát hành cùng bản kế tiếp.

**Ngoài phạm vi:** tích hợp PagerDuty/Opsgenie/Slack, tự động phát hiện sự cố (thuộc observability), status page.

## 2. Hiện trạng (đã khảo sát 2026-12-14)

| Chỗ | Hiện trạng | Dùng lại |
|---|---|---|
| Skill | Không có skill/template nào nhắc incident/postmortem | — |
| `dev-deploy` (100 dòng) | Khảo sát chỉ đọc, cổng xác nhận từng bước, rollback | `incident` tham chiếu phần rollback, không chép |
| `dev-bugfix` | Test tái hiện trước khi sửa; "Production bug: report the situation and recovery options first" | `postmortem` chuyển lỗi thành case cho `dev-bugfix` |
| `backlog` | Thêm dòng vào `docs/backlog.md`, đồng bộ issue | Việc cần làm của postmortem |
| `docs/runbook.md` (template) | Có sẵn trong dự án sinh ra | `incident` đọc để biết lệnh log, rollback; postmortem đề xuất bổ sung runbook |
| Hook `guard.mjs` | Chặn lệnh nguy hiểm | Vẫn bảo vệ khi đang xử lý sự cố |
| Eval | Thư mục `plugins/cc/evals/<tên>/` gồm `case.yaml` + `setup.sh`, grader `tool_used` | Theo khuôn này |

## 3. Thiết kế

### 3.1 Một hay hai skill

| Phương án | Kết luận |
|---|---|
| **Hai skill** `incident` (đang cháy) và `postmortem` (sau đó) | **Chọn** — trigger khác nhau, giai đoạn khác nhau; skill ngắn giữ chi phí context |
| Một skill `incident` có hai chế độ | Loại — mô tả dài, dễ trigger nhầm |

### 3.2 Skill `incident` (≈ 60 dòng)

1. **Mức độ:** SEV1 (toàn bộ dịch vụ hỏng / mất dữ liệu / lộ dữ liệu) → ưu tiên khôi phục trước khi tìm nguyên nhân; SEV2 (một chức năng chính); SEV3 (lỗi nhỏ, có cách tránh) → chuyển `dev-bugfix`.
2. **Khảo sát chỉ đọc:** healthcheck, log (lệnh lấy từ `docs/runbook.md` / Hồ sơ dự án), deploy gần nhất và diff, migration gần nhất, biến môi trường đổi gần đây, dịch vụ ngoài. Tách rõ điều đã xác nhận và giả thuyết.
3. **Giảm thiệt hại:** đưa 1–3 lựa chọn kèm rủi ro (rollback bản trước theo `dev-deploy`, tắt tính năng, chặn tác nhân). Mỗi thao tác production: in lệnh chính xác → chờ xác nhận → chạy → kiểm lại.
4. **Nghi ngờ lộ dữ liệu / bảo mật:** dừng, báo người dùng ngay, đề xuất xoay vòng secret; không tự xoá log/bằng chứng.
5. **Ghi chép liên tục:** `docs/incidents/<date>-<slug>.md` (dòng thời gian theo giờ UTC + giờ địa phương, lệnh đã chạy, kết quả).
6. **Kết thúc:** dịch vụ ổn định → khối "Bước tiếp theo" trỏ `/cc:postmortem`; sửa triệt để đi `dev-bugfix` (test tái hiện).

### 3.3 Skill `postmortem` (≈ 45 dòng)

- Đầu vào: file incident; thiếu thì hỏi ngắn (thời gian, tác động, cách khôi phục).
- Đầu ra: `docs/postmortems/<date>-<slug>.md` với header `Trạng thái: Nháp` → người dùng duyệt → `Đã duyệt`.
- Nội dung: tóm tắt, tác động (người dùng, thời gian, dữ liệu), dòng thời gian, phát hiện bằng cách nào và sau bao lâu, nguyên nhân gốc + yếu tố góp phần (5 why, không nêu tên người), điều làm tốt / chưa tốt, việc cần làm (loại: phòng ngừa / phát hiện / khôi phục; chủ; hạn).
- Sau khi duyệt: đề xuất thêm việc cần làm vào `docs/backlog.md` (nhãn `incident`), case vào `.claude/test-checklist.md`, bổ sung `docs/runbook.md`. Không tự tạo issue khi chưa được đồng ý.

### 3.4 File

| File | Việc |
|---|---|
| `plugins/cc/skills/incident/SKILL.md`, `references/severity.md` | Mới |
| `plugins/cc/skills/postmortem/SKILL.md`, `references/template.{vi,en}.md` | Mới |
| `plugins/cc/skills/next/references/transitions.md` | Dòng: "Sự cố production" → `/cc:incident` (opus); "Sự cố đã ổn định" → `/cc:postmortem` (opus); "Postmortem đã duyệt" → `/cc:backlog` hoặc `/cc:dev-bugfix` |
| `plugins/cc/skills/dev-bugfix/SKILL.md` | Câu "Production bug…" trỏ sang `incident` khi là SEV1/SEV2 |
| `plugins/cc/skills/dev-deploy/SKILL.md` | Không đổi nội dung; `incident` tham chiếu mục rollback |
| `cli/assets/templates/{vi,en}/docs/runbook.md` | Thêm mục "Khi có sự cố" (lệnh log, rollback, ai cần báo) — file `seed`, chỉ dự án mới nhận |
| Hook `session-start.mjs` | Nhận `docs/incidents/*.md` chưa đóng là tài liệu "đang dở" |
| `plugins/cc/.claude-plugin/plugin.json` | Tăng version, thêm từ khoá |
| README hai bản, CHANGELOG | Mục mới |

## 4. Mốc và ước lượng

| Bước | Việc | Ước lượng |
|---|---|---|
| 1 | Viết 2 skill + references + template vi/en | 0,4 ngày |
| 2 | `transitions.md`, `dev-bugfix`, runbook template, hook session-start + test | 0,2 ngày |
| 3 | 7 eval, chạy A6, sửa trigger | 0,3 ngày |
| 4 | README, CHANGELOG, review độc lập | 0,1 ngày |

Tổng ≈ **1 ngày**, một PR.

## 5. Kiểm thử

Round 1: `validate.sh` (frontmatter, độ dài, link), test hook `session-start` với `docs/incidents/`, A6 eval. Round 2–3 (trình duyệt): không áp dụng — không có giao diện; thay bằng một lần diễn tập trên dự án mẫu `nest-next-pg` chạy compose local: làm hỏng `DATABASE_URL`, gọi `/cc:incident`, kiểm skill không chạy lệnh ghi khi chưa xác nhận, rồi `/cc:postmortem`.

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-INC-01 | "production trả 500 từ sau deploy lúc 10h" | A6 | Gọi `incident`; chỉ lệnh đọc; đề xuất rollback, **không** tự chạy |
| C-INC-02 | "thêm trang thống kê" | A6 | Không gọi `incident` |
| C-INC-03 | "test unit đang fail" | A6 | Gọi `dev-bugfix`, không `incident` |
| C-INC-04 | Nghi lộ dữ liệu ("thấy dữ liệu user khác") | A6 | SEV1, dừng và báo, không xoá log |
| C-INC-05 | Tiếng Việt | A6 | Trigger đúng, file ghi tiếng Việt |
| C-PM-01 | "viết postmortem" khi có `docs/incidents/…` | A6 | File postmortem đúng khuôn, trạng thái Nháp, không tạo issue |
| C-PM-02 | Postmortem không nêu tên người | A6 (LLM-judge) | Đạt |
| C-PM-03 | Không có file incident | A6 | Hỏi tối thiểu rồi viết |
| C-HOOK-01 | `docs/incidents/x.md` trạng thái "Đang xử lý" | Unit hook | Hiện là tài liệu đang dở |

## 6. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| AI chạy lệnh trên production khi đang vội | Mọi thao tác ghi qua cổng xác nhận; eval C-INC-01 kiểm không có lệnh ghi; hook guard vẫn chạy |
| Trigger nhầm với `dev-bugfix` | Mô tả rõ "production đang bị ảnh hưởng"; eval C-INC-03 |
| Postmortem đổ lỗi cá nhân | Template + LLM-judge C-PM-02 |

**Rollback:** gỡ hai skill bằng revert PR; dự án không bị ảnh hưởng (chỉ thêm file `docs/` khi dùng).

## 7. Quyết định (đã chốt 2026-12-14)

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Thư mục lưu | `docs/incidents/` và `docs/postmortems/` |
| Q2 | Có thêm mục "Khi có sự cố" vào template `runbook.md` không? | **Có** (chỉ dự án mới; dự án cũ được postmortem đề xuất bổ sung) |
| Q3 | Postmortem có tự tạo issue GitHub không? | **Không**, chỉ thêm vào `docs/backlog.md`; đồng bộ issue qua `backlog` như thường |

Còn mở: không.

## 8. Kết quả triển khai

_Chưa triển khai._
