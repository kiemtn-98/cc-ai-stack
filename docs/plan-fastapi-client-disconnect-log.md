# Plan: Không ghi 500 khi client ngắt lúc đang tải file (FastAPI)

- **Trạng thái:** Đã triển khai 2026-12-29 (nhánh `fix/fastapi-client-disconnect-log`), chờ review PR
- **Ngày tạo:** 2026-12-29
- **Nguồn:** phát hiện khi làm [`plan-nestjs-aborted-request-log.md`](plan-nestjs-aborted-request-log.md); việc nhỏ trong [`remaining-work.md`](remaining-work.md) mục 3
- **Cỡ task:** **S**, một PR
- **Phụ thuộc:** PR #171 (đã merge)

## 1. Lỗi

Khi người dùng mất mạng hoặc đóng trang lúc đang tải file, API ghi `POST /api/files 500` kèm một dòng `ERROR` có traceback. Dự án bật Sentry nhận thêm một lỗi `ClientDisconnect`.

API không hỏng gì: file tạm được xoá, lượt tải được trả lại, không có dòng nào trong database. Hậu quả là báo động giả: `500` làm tăng tỉ lệ lỗi 5xx và Sentry có lỗi không cần sửa.

## 2. Kết quả khảo sát

Starlette ném `ClientDisconnect` khi route đang đọc `request.stream()` mà client ngắt. `RequestLogMiddleware` (`py-fastapi/overlay/src/app/request_log.py`) bắt mọi `Exception` như lỗi bất ngờ. Trong template chỉ route tải file đọc stream.

Đã thử bằng app sinh ra (uvicorn thật, Sentry với transport giả), client ngắt giữa chừng:

| Tình huống | Hiện tại | Sau khi sửa thử |
|---|---|---|
| Đang gửi body, route đọc stream | **500, 1 dòng ERROR, 1 lỗi Sentry** | 499, không ERROR, không Sentry |
| Đang gửi body JSON | 400 | 400 |
| Đang chờ trả lời (`async` và `def`) | 200 | 200 |
| Đang nhận luồng SSE | 200 | 200 |
| Client ngắt, sau đó code ném lỗi thật | 500, ERROR, Sentry | 500, ERROR, Sentry (giữ nguyên) |
| Client ngắt, lỗi thật bọc ngoài `ClientDisconnect` | 500, ERROR, Sentry | 500, ERROR, Sentry (giữ nguyên) |

Tích hợp của Sentry với Starlette không tự gửi lỗi này, nên chỉ cần sửa middleware.

## 3. Cách sửa

Trong `RequestLogMiddleware`, thêm một nhánh trước `except Exception`:

```python
except ClientDisconnect:
    # The client left while its body was arriving: nothing failed here, and nobody is left to answer.
    if not answered:
        status = 499
```

Dùng `499` cho giống NestJS (#171).

**Không làm**
- **Client ngắt khi đang chờ trả lời vẫn ghi 200**, khác NestJS (`499`). Ở FastAPI, app đã xử lý xong và đã trả lời; uvicorn bỏ câu trả lời mà không báo cho app. Muốn biết phải theo dõi kết nối song song với mọi request, không đáng so với lợi ích.
- **Body JSON gửi dở vẫn ghi 400:** FastAPI tự đổi thành lỗi đọc body, không gây báo động.
- Không đổi mã trả cho client.

## 4. Ma trận test

| ID | Case | Mong đợi | File |
|---|---|---|---|
| CD-01 | Client ngắt khi route đang đọc stream (socket và uvicorn thật) | Một dòng `request` với `status: 499`, không có dòng `error` | `py-fastapi` `test_errors_and_logs.py` |
| CD-02 | Như CD-01 | `observability.report` không được gọi | như trên |
| CD-03 | Client ngắt, sau đó code ném lỗi thật | `500`, có dòng `error`, `report` được gọi một lần | như trên |
| CD-04 | Client ngắt khi đang tải file lên `/api/files` | Không còn file tạm, không có dòng trong DB, tải tiếp được | `storage-fastapi` `test_slow_uploads.py` |
| CD-05 | Test sẵn có (log, lỗi, Sentry, storage) | Vẫn pass | có sẵn |

## 5. Các bước

1. Viết CD-01 tới CD-04, chạy trên code cũ. CD-01 và CD-02 phải fail; CD-03 và CD-04 giữ hành vi nên phải pass sẵn.
2. Sửa middleware, chạy lại.
3. Sinh dự án `fastapi-next-pg` với `storage: local-volume` và `observability: sentry`: ruff, mypy, unit, coverage, e2e với Postgres.
4. Test trên trình duyệt (Claude in Chrome, rồi Playwright): tải, liệt kê, tải về, xoá. Bỏ dở lượt tải bằng socket, gọi thẳng API và qua proxy của Next, đối chiếu log.
5. Cập nhật snapshot của CLI có chứa hash của `request_log.py` và `test_errors_and_logs.py`; kiểm tra diff chỉ đổi hai file đó. Chạy test của repo.
6. Thêm mục "Fixed" vào `CHANGELOG.md`, xoá dòng FastAPI ở `remaining-work.md`, ghi kết quả vào file này.

**Ước lượng:** 25–35 phút phần của Claude, chưa tính CI.

## 6. Rủi ro và lưu ý

- `ClientDisconnect` chỉ do Starlette ném khi client ngắt, nên không giấu nhầm lỗi của ứng dụng.
- Code của dự án tự đọc `request.stream()` ở route khác cũng được áp dụng.
- **Dự án đã sinh:** `update` không theo dõi code trong `apps/api`, phải chép tay `apps/api/src/app/request_log.py`. CHANGELOG ghi rõ.
- Không có migration, không đổi `.env`, không đổi API.

## 7. Cần bạn quyết định

1. Giữ `200` khi client ngắt lúc đang chờ trả lời? Đề xuất: **có**, vì lý do ở mục 3.

## 8. Kết quả triển khai

Đã duyệt theo đề xuất ở mục 7 (giữ `200` khi client ngắt lúc đang chờ trả lời).

**Đã làm**
- `app/request_log.py`: nhánh `except ClientDisconnect`, ghi `499` khi chưa trả lời.
- Test: một test tham số hoá hai case trong `test_errors_and_logs.py` (CD-01, CD-02 ở case `stream`, CD-03 ở case `late-failure`); CD-04 trong `test_slow_uploads.py`.
- Cập nhật 5 snapshot; diff chỉ đổi hash của `request_log.py` và `test_errors_and_logs.py`.
- `CHANGELOG.md` mục Unreleased.

**Test**

| Vòng | Kết quả |
|---|---|
| Test mới trên code cũ | CD-01/02 fail (`500` thay vì `499`); CD-03, CD-04 pass sẵn |
| `fastapi-next-pg` + storage + Sentry | ruff, mypy sạch; unit 136 pass, 2 skip, 10 lần liên tiếp; e2e Postgres 11/11 |
| Coverage dự án thử | tổng 99%; `request_log.py` 96% |
| Repo | CLI 2035/2035 (coverage dòng 98,28%), hook 329/329, script release 46/46, lint, typecheck, `release-check --offline` |
| Claude in Chrome | Đăng ký, tải, liệt kê, tải về, xoá |
| Playwright | Tải lên, tải về; file sai loại 415 |
| Bỏ dở lượt tải, gọi thẳng API và qua proxy Next | `499`, không có dòng lỗi, không event Sentry, không còn file tạm |
| Đối chứng: cùng thao tác trên code cũ | `500`, 2 dòng lỗi, 2 event `ClientDisconnect` |

Event Sentry được đếm bằng một server giả trên máy, nhận dữ liệu SDK gửi thật.

**Chưa thử:** tài khoản Sentry thật; CI `scaffold-e2e` và `deploy-e2e` chạy khi mở PR.

**Lưu ý vận hành**
- Không đổi `.env`, không migration, không đổi API.
- Dự án đã sinh phải chép tay `apps/api/src/app/request_log.py`.
