# Màn hình của app

Dùng cho mọi task thêm hoặc sửa màn hình của web hoặc app Expo. Giao diện giản dị, quen thuộc; màn sau phải giống màn trước.

Nếu task cần plan mà plan chưa được duyệt thì viết plan (`plan.md`) và không sửa code.

## Đọc trước khi viết

`docs/ui.md` nếu có, các component UI và biến màu của dự án, một màn đang có, và hàm gọi API.

## Khi viết

- Dùng lại component và icon của dự án; không thêm thư viện thứ hai. Thiếu component shadcn/ui thì chạy `pnpm dlx shadcn@latest add <name>` rồi đọc diff và ghim phiên bản gói được thêm.
- Màu lấy từ biến, không viết giá trị trực tiếp.
- Logic của màn đặt trong `src/<tính năng>`, không đặt trong file trang hay route: coverage không đo các file đó.
- Gọi API qua hàm chung; form dùng thư viện form và schema của dự án, server vẫn là nơi quyết định.
- Chữ lấy từ `src/i18n` nếu app có: thêm khoá ở mọi ngôn ngữ, không viết cứng trong màn hình.
- Toast chỉ báo kết quả thao tác; lỗi nhập liệu nằm cạnh ô nhập.

## Mỗi màn

- Đủ trạng thái đang tải, rỗng, lỗi và không có quyền.
- Ô nhập có nhãn, thấy được focus, dùng được bằng bàn phím, đủ tương phản ở cả sáng và tối.
- Không cuộn ngang ở 320 px.

## App Expo

- Dựng từ `src/components/ui` (`Screen`, `Text`, `Field`, `Button`, `Alert`, `Spinner`), màu lấy từ `useTheme()` của `src/theme.ts`; không viết màu trực tiếp, không thêm thư viện component hay styling.
- File route trong `src/app` chỉ hiện một màn của `src/<tính năng>`.
- Gọi API qua `api()` của `src/lib/api.ts`.
- Danh sách dùng `FlatList`, có kéo để tải lại và nút thử lại khi lỗi.
- Vùng bấm cao tối thiểu 44 pt, theo cỡ chữ của máy, có nhãn hoặc role; kết quả chỉ thấy trên màn hình thì cũng đọc cho screen reader (`AccessibilityInfo`).
- Xem trên máy thật hoặc máy ảo ở cả sáng và tối khi có thể; không xem được thì nói rõ.

Màn mới có ít nhất một test cho các trạng thái. Xem màn ở hai cỡ, cả sáng và tối. Ghi quyết định lâu dài về màu và bố cục vào `docs/ui.md`.
