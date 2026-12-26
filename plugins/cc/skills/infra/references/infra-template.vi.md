# Hạ tầng: <tên dự án>

- **Trạng thái:** Đề xuất
- **Cập nhật:** YYYY-MM-DD
- **Nơi chạy:** <infra.target> · **Môi trường:** <infra.envs>

## Môi trường
| Môi trường | Host | Domain | Kích hoạt | Người duyệt | Dữ liệu |
|---|---|---|---|---|---|

## Topology
```mermaid
flowchart LR
  user --> proxy --> web
  proxy --> api --> db[(Postgres)]
```
Cổng public: <danh sách>.

## Secret và biến
Chỉ ghi tên, không ghi giá trị.
| Tên | Lưu ở đâu | Ai tạo |
|---|---|---|

Checklist cấu hình lần đầu:
- [ ] ...

## Pipeline
Build, push, deploy dev tự động, prod có duyệt. Migration chạy ở đâu.

## Mobile
Chỉ khi `mobile: expo`; nếu không thì xoá.

- Địa chỉ API của bản build `preview` và `production` (`apps/mobile/eas.json`), bundle id.
- Phát hành: chạy tay `mobile-release.yml`; environment `mobile-preview` và `mobile-prod`, cả hai chỉ cho nhánh main, `mobile-prod` có người duyệt; `EXPO_TOKEN` là secret của từng environment, không đặt ở mức repo.
- Người dùng tự làm: tài khoản Expo, Apple Developer, Google Play, build lần đầu từ máy của họ (liên kết project, credential ký), submit lên store.

## Backup và khôi phục
Tần suất, nơi lưu ngoài server, lệnh khôi phục, **đã thử khôi phục chưa** (có/không, ngày).

File: chỉ khi file nằm trên server của dự án (`data.storage: local-volume`, `seaweedfs`, `minio`, hoặc kho `other` chạy tại đó); nếu không thì xoá.

- Tần suất, nơi lưu ngoài server (bản sao không bị xoá chỉ vì nguồn đã xoá), lệnh khôi phục, **đã thử khôi phục chưa** (có/không, ngày).
- Thứ tự: dump database trước, chép file sau.
- `scripts/backup.sh` không sao lưu file: ghi script hoặc job làm việc đó, hoặc "chưa làm".

## Observability
Log, health check, error tracking (`infra.observability`), cảnh báo tối thiểu.

## Chi phí
Ước tính theo tháng cho từng môi trường, giá tra ngày YYYY-MM-DD.

## Rủi ro và việc chưa làm
