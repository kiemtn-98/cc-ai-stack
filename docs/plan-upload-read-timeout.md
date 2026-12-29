# Plan: Hạn chờ dữ liệu khi tải file lên (Gin, FastAPI)

- **Trạng thái:** Đã triển khai 2026-12-29 (nhánh `fix/upload-read-timeout`), chờ review PR
- **Ngày tạo:** 2026-12-29
- **Nguồn:** việc nhỏ trong [`remaining-work.md`](remaining-work.md) mục 3; còn lại từ gói storage
- **Cỡ task:** **S**, một PR

## 1. Lỗi

Mỗi tài khoản được tải 3 file cùng lúc (`uploadsAtOnce = 3`). Lượt tải chỉ được trả lại khi đọc xong body. Server không đặt hạn đọc body, nên khi client gửi nửa chừng rồi im (mất sóng, máy ngủ), lượt đó bị giữ tới khi kết nối TCP đóng. Ba lượt như vậy làm tài khoản nhận 429 `Too many uploads at once` ở mọi lần tải sau.

Chỉ tài khoản đó bị ảnh hưởng, không mất dữ liệu. Mỗi kết nối treo còn giữ một goroutine và một file tạm.

## 2. Kết quả khảo sát

| Backend | Có lỗi? | Căn cứ |
|---|---|---|
| Gin | **Có** | `pg-gorm-goose/.../app.go:142` chỉ có `ReadHeaderTimeout`. Thử bằng server tạm: không có câu trả lời |
| FastAPI | **Có** (chưa được ghi nhận trước đây) | uvicorn 0.56.0 không có hạn đọc body. Thử bằng server tạm: sau 45 giây vẫn chờ |
| NestJS | Có giới hạn sẵn | `requestTimeout` mặc định của Node là 300 giây cho cả request. Đã thử, xem mục 8 |
| Spring | Có giới hạn sẵn | Tomcat có hạn chờ mỗi lần đọc. Theo tài liệu, chưa thử |

- Caddy trong gói VPS không đặt timeout, nên không che được lỗi này.
- Web (React, Vue) hiện "tải lên thất bại" cho mọi mã ngoài 409, 413, 415: không phải sửa.

## 3. Cách sửa

Hạn chờ **30 giây không nhận thêm byte nào**, tính lại sau mỗi lần nhận dữ liệu. Mạng chậm nhưng còn gửi thì không bị cắt.

**Gin** (`storage-gin/overlay/internal/files/`)
- Bọc `c.Request.Body` bằng một reader gọi `http.NewResponseController(c.Writer).SetReadDeadline(now + 30s)` trước mỗi lần đọc. Gin 1.12 có `Unwrap()` nên gọi được; `realtime-gin` đã dùng cách tương tự cho chiều ghi.
- Đặt hạn một lần ngay đầu handler `upload`. Nếu không, các lần từ chối sớm (429, hết dung lượng, sai tên) cũng treo, vì Go đọc bỏ phần body còn lại trước khi trả lời. Đã thử: không có hạn thì 429 không tới được client; có hạn thì tới.
- Thời hạn là một trường của handler hoặc service, để test dùng giá trị ngắn. Không thêm biến môi trường.

**FastAPI** (`storage-fastapi/overlay/src/app/storage/service.py`)
- Trong `_receive`, bọc từng lần lấy chunk bằng `asyncio.timeout(30)`. Hết hạn thì trả lỗi kèm `Connection: close`, như nhánh 413 đang làm. `finally` sẵn có trả lượt và xoá file tạm.

**Mã lỗi:** 400 `the upload was cut off`, là câu Gin đang trả khi body bị đứt. Không dùng 408 vì trình duyệt có thể tự gửi lại request.

**Không làm**
- Không đặt `ReadTimeout` cho cả server Gin: nó sẽ cắt luồng SSE của realtime và các lượt tải chậm nhưng hợp lệ.
- Không thêm hạn cho các route JSON: chúng không giữ lượt nào.

## 4. Ma trận test

| ID | Case | Mong đợi | Gin | FastAPI |
|---|---|---|---|---|
| UT-01 | Gửi vài byte rồi im (kết nối TCP thật) | 400 sau hạn chờ, kết nối đóng | test mới | test mới |
| UT-02 | Ba lượt treo, đợi hết hạn, tải file thứ tư | 201 | test mới | test mới |
| UT-03 | Sau UT-01 | không còn file tạm, không có dòng trong DB | test mới | test mới |
| UT-04 | Gửi chậm, tổng thời gian dài hơn hạn, mỗi quãng ngắn hơn hạn | 201 | test mới | test mới |
| UT-05 | Bị từ chối 429 khi body còn dở | client nhận 429 | test mới | test mới |
| UT-06 | Hai lần tải liên tiếp trên một kết nối, nghỉ giữa lâu hơn hạn | cả hai 201 | test mới | không cần (hạn không đặt trên socket) |
| UT-07 | Các test storage và realtime sẵn có | vẫn pass | có sẵn | có sẵn |

`httptest.NewRecorder` không có hạn đọc, nên UT-01 tới UT-06 của Gin dùng `httptest.NewServer` và socket thật. Handler phải bỏ qua lỗi "không hỗ trợ" của `SetReadDeadline` để các test cũ vẫn chạy.

## 5. Các bước

1. Viết UT-01, UT-02 cho Gin và FastAPI, chạy để thấy fail.
2. Sửa hai backend, thêm các test còn lại.
3. Sinh hai dự án `gin-next-pg` và `fastapi-next-pg` với `storage: local-volume` (Gin thêm `realtime`). Chạy lint, test, coverage và e2e với Postgres.
4. Test trên trình duyệt (Claude in Chrome, rồi Playwright): tải, liệt kê, tải về, xoá. Với Gin, thêm ba kết nối treo rồi tải file từ giao diện.
5. Thử nhanh NestJS và Spring với một kết nối treo để xác nhận bảng ở mục 2. Nếu sai thì ghi thành việc riêng.
6. Thêm mục "Fixed" vào `CHANGELOG.md`, xoá dòng tương ứng ở `remaining-work.md`, ghi kết quả vào file này.

## 6. Rủi ro và lưu ý

- **Client nhỏ giọt từng byte** vẫn giữ được lượt, nhưng chỉ chặn chính tài khoản đó. Muốn chặn cả trường hợp này phải thêm hạn tổng thời gian.
- **Mất sóng quá 30 giây** thì phải tải lại từ đầu. Hiện cũng không có tải tiếp.
- **Dự án đã sinh:** `update` không theo dõi code trong `apps/api` (`ownership.json`), nên không mang phần sửa vào. CHANGELOG ghi rõ file cần chép tay.
- Không có migration, không đổi `.env`, không đổi API.
- Bản sửa tới người dùng khi phát hành `1.1.1`.

## 7. Cần bạn quyết định

1. Sửa luôn FastAPI trong cùng PR? Đề xuất: **có**, vì cùng lỗi và phần sửa nhỏ.
2. Hạn chờ 30 giây? Đề xuất: **có**.

## 8. Kết quả triển khai

Đã duyệt theo cả hai đề xuất ở mục 7 (sửa cả FastAPI, hạn 30 giây).

**Đã làm**
- Gin: `idleBody` trong `internal/files/routes.go` gia hạn trước mỗi lần đọc; đặt hạn ngay đầu handler khi request có body; hằng `idleTimeout` trong `service.go`.
- FastAPI: `_arriving` trong `app/storage/service.py`, hằng `IDLE_SECONDS`.
- Test mới dùng server và socket thật: Gin `internal/files/slow_test.go` (5 test), FastAPI `tests/unit/test_slow_uploads.py` (4 test). UT-03 nằm chung trong test của UT-01.
- `CHANGELOG.md` mục Unreleased.

**Test**

| Vòng | Kết quả |
|---|---|
| Test mới chạy trên code cũ | Fail đúng lý do (Gin 3/5, hai test còn lại giữ hành vi nên pass sẵn; FastAPI timeout khi chờ câu trả lời) |
| `gin-next-pg` + storage + realtime | gofmt, staticcheck, vet sạch; e2e với Postgres 103/103; coverage 84,7% (tối thiểu 80%), package `files` 82,2%; `files` chạy `-race -count=10` sạch |
| `fastapi-next-pg` + storage | ruff, mypy sạch; unit 130 pass, 2 skip, 12 lần liên tiếp; e2e 11/11; coverage 98,7% |
| Repo | CLI 2035/2035, hook 329/329, script release 46/46, lint, typecheck, `release-check --offline` |
| Claude in Chrome (Gin) | 3 kết nối treo: tải bị từ chối (429), 30 giây sau trả 400 cho cả ba, tải lại được; tải về và xoá được |
| Playwright (FastAPI) | Như trên; file sai loại bị từ chối (415) |
| Tải chậm thật (50 giây, nghỉ 10 giây giữa các đợt) | 201 ở cả hai API |

Trong lúc test, test "ba lượt treo" của FastAPI thỉnh thoảng nhận 500: unit test dùng SQLite một kết nối chung, ba request query cùng lúc thì lỗi. Đã sửa test để mở lần lượt; code không đổi.

**Chưa thử**
- Spring: máy chỉ có JDK 17, scaffold cần JDK 25.
- CI `scaffold-e2e` với bản sửa: chạy khi mở PR.

**NestJS (bước 5):** ba kết nối treo nhận 408 sau 326 giây (`requestTimeout` của Node), đúng như mục 2. Không lưu file hay dòng nào. Phát hiện thêm: log truy cập của API ghi ba request đó là `201`, vì Node tự gửi 408 còn log lấy mã mặc định của route. Không sửa trong task này.

**Lưu ý vận hành**
- Không đổi `.env`, không migration, không đổi API.
- Dự án đã sinh phải chép tay (xem `CHANGELOG.md`).
- Phát hiện thêm, có sẵn từ trước: qua `pnpm dev`, proxy của Next chỉ chuyển 10 MB đầu, nên file lớn hơn nhận 500 thay vì 413. Deploy thật không bị, vì Caddy gửi `/api` thẳng vào API. Gọi thẳng API trả 413.
- Các route từ chối trước khi vào handler (401, 415) vẫn chờ body không có hạn; chúng không giữ lượt tải nào.
