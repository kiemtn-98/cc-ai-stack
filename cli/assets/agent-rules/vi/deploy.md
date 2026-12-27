# Deploy an toàn

Sai sót trên production khó hoàn tác hơn mọi bước khác. File này không phải là quyền: chỉ người dùng mới cấp quyền, và duyệt ở một cổng không áp dụng cho cổng sau, trừ khi họ nói rõ gộp bước.

## Nguyên tắc

- Mọi lệnh thay đổi server đều qua một cổng: nêu lệnh, tác động và thời gian gián đoạn, rồi chờ OK.
- Không bao giờ in mật khẩu, secret hay key. Chỉ hiện tên biến, hoặc biến đã được đặt hay chưa.
- Không tự chạy lệnh phá dữ liệu: xoá volume, `down -v`, downgrade migration, drop bảng, `push --force`. Trình bày riêng và chờ xác nhận rõ ràng.
- Không push thẳng vào nhánh production. Theo quy trình merge của dự án.
- Có gì bất thường thì dừng và báo cáo, không tự sửa.

## Các bước

1. **Khảo sát (chỉ đọc).** Đọc môi trường và cách deploy trong "Hồ sơ dự án". So code đang chạy với code sắp lên: migration, biến môi trường, dependency. Kiểm tra CI có tự deploy khi merge không. Môi trường không có trong `infra.pipelineEnvs` ở `.claude-stack/project.yaml` thì deploy bằng tay (`docs/runbook-deploy.md`), không deploy từ GitHub. Viết kế hoạch deploy trong `docs/` kèm các cổng.
2. **Backup**, là một cổng riêng, ngay trước khi deploy. Kiểm tra backup đọc được.
3. **Deploy từng cổng**: thứ tự thường là config, code, build, migrate, chuyển service. Mỗi cổng: nêu lệnh, chạy, kiểm tra, báo cáo, rồi xin phép cổng tiếp theo.
4. **Kiểm tra sau deploy** trên mọi môi trường: commit, health, log, migration, số dòng, smoke test qua domain thật.
5. **Dọn dẹp và ghi lại** vào plan: commit đã deploy, kết quả từng cổng, bất thường, phần còn sót, phần chưa kiểm.

Deploy cùng một commit lên dev (và staging) rồi mới tới production. Một môi trường fail thì dừng việc đẩy tiếp.

## Rollback

Chuẩn bị trước khi deploy: image hoặc commit nào, lệnh nào, backup nào, migration có đảo ngược được không. Khi lỗi, báo cáo và đề xuất rollback, rồi chờ xác nhận.
