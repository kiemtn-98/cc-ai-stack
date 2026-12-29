# Plan: Log đúng khi request bị ngắt giữa chừng (NestJS)

- **Trạng thái:** Đã triển khai 2026-12-29 (nhánh `fix/nestjs-aborted-request-log`), chờ review PR
- **Ngày tạo:** 2026-12-29
- **Nguồn:** phát hiện khi làm [`plan-upload-read-timeout.md`](plan-upload-read-timeout.md); việc nhỏ trong [`remaining-work.md`](remaining-work.md) mục 3
- **Cỡ task:** **S**, một PR

## 1. Lỗi

Khi kết nối đóng trước khi API trả lời, log truy cập vẫn ghi mã thành công. Ví dụ ba lượt tải bị treo: client nhận `408`, log ghi `POST /api/files 201 326023ms`.

Không mất hay hỏng dữ liệu, nhưng log làm người điều tra tưởng request đã thành công.

## 2. Kết quả khảo sát

`ts-nestjs/overlay/src/logging/request-log.ts` ghi `response.statusCode` khi có sự kiện `close`. Nếu chưa gửi gì, đó chỉ là mã mặc định của route (`201` với POST, `200` với GET).

Đã thử bằng một server Express 5.3.0 tạm:

| Tình huống | `statusCode` | `headersSent` | Log hiện tại |
|---|---|---|---|
| Body dừng giữa chừng, Node tự trả 408 | 201 | **false** | Sai |
| Client ngắt khi đang gửi body | 201 | **false** | Sai |
| Client ngắt khi đang chờ trả lời | 200 | **false** | Sai |
| Đóng luồng SSE (realtime) | 200 | true | Đúng |
| Tải về bị ngắt giữa chừng | 200 | true | Đúng (mã đã gửi) |
| Trả lời bình thường, 204 | 200, 204 | true | Đúng |

`headersSent` phân biệt đúng cả sáu tình huống. `writableFinished` thì không: nó cũng là `false` với SSE.

**Phát hiện thêm, cùng nguyên nhân:** mỗi lượt tải bị ngắt còn sinh một dòng `ERROR ... aborted` kèm stack, từ `errors/api-exception.filter.ts`. Nhánh đó cũng gọi `reportError`, nên dự án bật Sentry nhận một lỗi mỗi lần người dùng mất mạng khi đang tải file. Route nhận JSON không bị, vì body parser báo lỗi 400 riêng.

**Backend khác**
- FastAPI: client ngắt khi đang tải thì ghi 500 kèm traceback, và cũng gọi `observability.report`. Không ghi nhầm thành công.
- Gin: đã trả 400 khi body bị đứt.
- Spring: chưa thử (cần JDK 25).

## 3. Cách sửa

1. **`request-log.ts`**: mã ghi log là `response.headersSent ? response.statusCode : 499`.
   - `499` là quy ước của nginx cho "client đóng kết nối trước khi có trả lời". Giữ `status` là số nên câu lọc log và cảnh báo theo `status` vẫn chạy, và không bị tính là lỗi 5xx.
   - Trường hợp Node tự trả 408 cũng ghi `499`: Express không biết mã Node đã gửi.
2. **`api-exception.filter.ts`**: nếu `request.errored === exception` thì đó là lỗi do client ngắt: không ghi ERROR, không gọi `reportError`. Đã thử: lỗi thật ném ra sau khi client ngắt không trùng đối tượng này, nên vẫn được ghi và báo.

**Không làm**
- Không đổi mã trả cho client.
- Không sửa FastAPI trong PR này; ghi thành việc riêng.

## 4. Ma trận test

Test dùng socket thật, đặt trong `api-exception.filter.spec.ts` (đã có sẵn app và hàm đọc log).

| ID | Case | Mong đợi |
|---|---|---|
| AB-01 | Client ngắt khi đang gửi body của route đọc stream | Một dòng `request`, `status: 499` |
| AB-02 | Client ngắt khi API chưa trả lời | `status: 499` |
| AB-03 | Như AB-01 | Không có dòng `error`, `reportError` không được gọi |
| AB-04 | Client ngắt, sau đó handler ném lỗi thật | Vẫn có dòng `error`, `reportError` được gọi |
| AB-05 | Đã gửi header rồi mới ngắt (như SSE) | `status: 200` |
| AB-06 | Client ngắt khi gọi `/api/health` | Có một dòng `499` (lỗi của health check vẫn đáng ghi) |
| AB-07 | Test log và lỗi sẵn có (LG-01 tới LG-06, ER-*) | Vẫn pass |

## 5. Các bước

1. Viết AB-01 tới AB-06, chạy trên code cũ. AB-04 và AB-05 giữ hành vi nên phải pass sẵn; bốn case còn lại phải fail.
2. Sửa hai file, chạy lại.
3. Sinh dự án `nest-next-pg` với `storage: local-volume` và `realtime`: lint, typecheck, unit, coverage, e2e với Postgres.
4. Test trên trình duyệt (Claude in Chrome, rồi Playwright): tải file rồi đóng tab giữa chừng, mở và đóng trang có realtime, đối chiếu log của API.
5. Chạy test của repo. Thêm mục "Fixed" vào `CHANGELOG.md`, cập nhật `remaining-work.md` (xoá dòng NestJS, thêm dòng FastAPI) và file này.

**Ước lượng:** 25–35 phút phần của Claude, chưa tính CI.

## 6. Rủi ro và lưu ý

- **`499` không có nghĩa là chưa có gì xảy ra.** Client có thể ngắt sau khi API đã ghi database. Dòng log chỉ nói client không nhận được câu trả lời.
- Ai đang đếm `2xx` từ log sẽ thấy số giảm nhẹ, đúng bằng số request bị ngắt.
- **Dự án đã sinh:** `update` không theo dõi code trong `apps/api`, phải chép tay hai file. CHANGELOG ghi rõ.
- Không có migration, không đổi `.env`, không đổi API.

## 7. Cần bạn quyết định

1. Ghi mã `499`? Đề xuất: **có**. Cách khác là bỏ `status` và thêm `aborted: true`, nhưng câu lọc log theo `status` sẽ bỏ sót các dòng này.
2. Sửa luôn dòng ERROR và Sentry (bước 2 mục 3) trong cùng PR? Đề xuất: **có**, vì cùng nguyên nhân và chỉ thêm một điều kiện.

## 8. Kết quả triển khai

Đã duyệt theo cả hai đề xuất ở mục 7.

**Đã làm**
- `logging/request-log.ts`: ghi `499` khi chưa gửi header.
- `errors/api-exception.filter.ts`: bỏ qua lỗi là `request.errored`.
- 5 test mới trong `api-exception.filter.spec.ts` (AB-03 nằm chung test của AB-01).
- Cập nhật 24 snapshot (21 ở `render-matrix`, 3 ở `scaffold-golden`); diff chỉ đổi hash của ba file trên.
- `CHANGELOG.md` mục Unreleased.

**Test**

| Vòng | Kết quả |
|---|---|
| Test mới trên code cũ | AB-01, AB-02, AB-06 fail; AB-04, AB-05 pass sẵn (giữ hành vi) |
| `nest-next-pg` + storage + realtime | lint, typecheck sạch; unit 141/141; e2e Postgres 25/25; `errors` chạy thêm 6 lần đều pass |
| Coverage dự án thử | dòng 96,46%, nhánh 88,88%; `request-log.ts` 100%, `api-exception.filter.ts` 93,1% dòng |
| Repo | CLI 2035/2035 (coverage dòng 98,28%), hook 329/329, script release 46/46, lint, typecheck, `release-check --offline` |
| Claude in Chrome | Tải, liệt kê, tải về bình thường; rời trang có realtime: `/api/events` ghi `200` |
| Playwright | Danh sách tự cập nhật giữa hai tab; file sai loại 415 |
| Bỏ dở lượt tải (socket), gọi thẳng API và qua proxy Next | Cả hai ghi `499`, không có dòng `error`, không lưu file |

Bóp băng thông bằng CDP để đóng tab giữa lượt tải không có tác dụng trên localhost (file tải xong trước), nên case bỏ dở được thử bằng socket.

**Chưa thử:** dự án bật Sentry thật (test dùng `reportError` giả); CI `scaffold-e2e` và `deploy-e2e` chạy khi mở PR.

**Lưu ý vận hành**
- Không đổi `.env`, không migration, không đổi API hay mã trả cho client.
- Dự án đã sinh phải chép tay hai file (xem `CHANGELOG.md`).
- Số `2xx` đếm từ log giảm đúng bằng số request bị ngắt.
