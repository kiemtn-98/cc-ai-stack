# Hướng dẫn thử app Expo trên iPhone

- **Ngày tạo:** 2026-12-28
- **Liên quan:** [`guide-expo-phone-trial.md`](guide-expo-phone-trial.md) (chuẩn bị máy tính, kết quả Android)
- **Cần:** iPhone chạy iOS 16.4 trở lên, cùng Wi-Fi với máy tính
- **Thời gian:** khoảng 1 giờ

Repo này public: không ghi IP, tên máy hay Apple ID vào file này.

## 1. Khác Android ở đâu

Dự án thử, API, Metro và 23 case **giống Android**. Những điểm khác:

| Mục | iPhone |
|---|---|
| Cài Expo Go | App Store. Tra ngày 2026-12-28: bản 58.x, hỗ trợ SDK 58. Không cần tài khoản Apple Developer, nhưng **cần tài khoản Expo** (xem mục 2) |
| Quét mã QR | Dùng app **Camera**, không quét trong Expo Go |
| Quyền mạng | iOS hỏi cho Expo Go truy cập **mạng cục bộ**. Phải chọn **Allow** |
| Trình đọc màn hình | VoiceOver |
| Đổi ngôn ngữ máy | iOS có thể đóng app; mở lại là được |
| Gỡ app | Token trong Keychain **có thể còn** sau khi gỡ. Với Expo Go đây không phải lỗi của app |

## 2. Chuẩn bị

**Máy tính:** làm mục 3 và 4 của [hướng dẫn chung](guide-expo-phone-trial.md) (mở lại hai cổng firewall, chạy database, API, Metro). Nếu còn thư mục dự án thử thì không phải sinh lại. Dùng lại được cả `probe.tsx` cho case 21–23; `src/i18n/plural.ts` phải có đoạn ghi đè quy tắc `vi`.

**iPhone:**

1. Cài **Expo Go** từ App Store và đăng nhập tài khoản Expo.
2. Mở Safari vào `http://<IP>:3001/api/health`. Phải thấy `"status":"ok"`.
3. Mở Camera, quét mã QR (hoặc trong Expo Go nhập `exp://<IP>:8081`).
4. Khi được hỏi quyền mạng cục bộ, chọn **Allow**. Lỡ từ chối: Cài đặt → Quyền riêng tư & Bảo mật → Mạng cục bộ → bật Expo Go.

**Lỗi "You need to be signed in to Expo Go and Expo CLI"** (hoặc "signed in to Expo Go as …, but not signed in to Expo CLI"): trên iPhone phải đăng nhập **cùng một tài khoản Expo** (miễn phí) ở cả Expo Go và máy tính. Đăng xuất trên điện thoại không giải quyết được (thấy ngày 2026-12-28; Android không bị).

Trong `apps/mobile` chạy `pnpm exec expo login`, rồi chạy lại Metro. Nhập mật khẩu trong terminal, không gửi qua chat. Máy dùng chung hoặc tài khoản của người khác thì thử xong chạy `pnpm exec expo logout`.

## 3. Giao diện và thao tác

Tạo tài khoản `thu@example.test`, mật khẩu `mat-khau-thu-123`. Nếu iOS gợi ý "Mật khẩu mạnh" thì chọn tự nhập.

| # | Làm gì | Mong đợi | iOS |
|---|---|---|---|
| 1 | Bấm tạo tài khoản khi ô trống; email sai; mật khẩu 3 ký tự | Lỗi cạnh đúng ô | |
| 2 | Bàn phím mở, chạm ô mật khẩu; thử cả khi xoay chữ to | Bàn phím không che ô đang nhập và nút chính; cuộn được. **Chú ý kỹ:** iOS xử lý bàn phím bằng cách khác Android | |
| 3 | Bấm đăng nhập hai lần thật nhanh | Chỉ một lần | |
| 4 | Thêm item bằng nút, rồi bằng phím "Done" | Item hiện, ô được xoá | |
| 5 | Kéo Trung tâm điều khiển, bật Chế độ tối khi app đang mở | Nền, chữ, ô nhập, header, thanh trạng thái đổi theo | |
| 6 | Cài đặt → Trợ năng → Màn hình & Cỡ chữ → Cỡ chữ lớn hơn, kéo tối đa | Không cắt, không chồng chữ; nút bấm được | |
| 7 | Xem vùng Dynamic Island hoặc tai thỏ, thanh Home; vuốt từ mép trái | Không bị che; thanh email và nút đăng xuất nằm trên thanh Home | |
| 8 | Bật VoiceOver, vuốt qua màn đăng nhập | Đọc đúng tên ô, nút, tiêu đề; thứ tự hợp lý | |
| 9 | Vẫn bật VoiceOver: bấm đăng nhập khi ô trống, rồi đăng nhập và thêm item | Nghe được lỗi, và "Item added." | |
| 10 | Có hơn 20 item (lệnh ở hướng dẫn chung), kéo để tải lại, bấm "Load more" | Không trùng, không thiếu | |
| 11 | Vuốt đóng Expo Go, mở lại | Vẫn đăng nhập | |
| 12 | Để app hơn 15 phút rồi thêm item | Thêm được, không bị đăng xuất | |
| 13 | Dừng API, kéo để tải lại | Trong khoảng 30 giây hiện lỗi và nút thử lại | |
| 14 | Bật API, bấm thử lại | Danh sách trở lại | |
| 15 | Mở `exp://<IP>:8081/--/khong-co` (quét mã QR của liên kết này) | Màn "không tìm thấy trang", về được trang chủ | |
| 16 | Đăng xuất, đóng app, mở lại | Vẫn ở màn đăng nhập | |

### Dùng VoiceOver

**Đặt phím tắt trước:** Cài đặt → Trợ năng → Phím tắt trợ năng (cuối trang) → chọn VoiceOver. Sau đó **bấm nhanh ba lần nút bên** để bật và tắt (máy có nút Home: bấm ba lần nút Home).

| Muốn làm | Cử chỉ |
|---|---|
| Sang mục kế hoặc trước | Vuốt một ngón sang phải hoặc trái |
| Bấm mục đang chọn | Chạm hai lần |
| Cuộn | Vuốt bằng ba ngón |

## 4. Ngôn ngữ

Cài đặt → Cài đặt chung → Ngôn ngữ & Vùng → Ngôn ngữ iPhone. Nhớ đường vào để đổi lại.

| # | Làm gì | Mong đợi | iOS |
|---|---|---|---|
| 17 | Tiếng Việt | Mọi chữ tiếng Việt, không còn key kiểu `items.add` | |
| 18 | English | Mọi chữ tiếng Anh | |
| 19 | Français | Hiện tiếng Anh, không crash | |
| 20 | Đổi ngôn ngữ rồi quay lại app | Chữ đúng ngôn ngữ mới, kể cả khi iOS khởi động lại app | |
| 21 | Xem khối chữ của `probe.tsx` ở `vi` | `0: none`, **`1 items (other)`**, `2 items (other)` | |
| 22 | Số | `vi`: `1.234.567,89`; `en`: `1,234,567.89` | |
| 23 | Ngày, ở cả hai ngôn ngữ | 4/3/2026 lúc 12:06. Cách viết có thể khác Android; chụp màn hình | |

## 5. Màn lỗi (tuỳ chọn)

Như mục "Màn lỗi" của hướng dẫn chung: ném lỗi tạm trong `items-screen.tsx`, mong đợi màn "Something went wrong" không lộ nội dung lỗi.

## 6. Dọn dẹp và gửi kết quả

- Tắt VoiceOver, trả lại cỡ chữ và ngôn ngữ.
- Trên máy tính làm mục 7 của hướng dẫn chung.
- Gửi: model iPhone, phiên bản iOS và Expo Go, số case Đạt / Lỗi / Chưa thử, ảnh chụp case lỗi và case 23.

**Chưa gồm:** bản build thật (EAS, TestFlight), Sentry native, chọn ngôn ngữ riêng cho app.

## 7. Kết quả lần thử 2026-12-28

iPhone (iOS 26 trở lên), Expo Go, SDK 58.

| Case | Kết quả |
|---|---|
| 1–6, 8–14, 16–23 | Đạt. Case 12: log API có `POST /api/auth/refresh 200` sau khi token hết hạn |
| 7 | **Lỗi của template:** tiêu đề và thanh trạng thái đè lên ô "Mục mới" và nút "Thêm". Đã sửa (`headerTransparent: false`), kiểm lại trên máy đạt |
| 15 | **Không đạt, lỗi của Expo Go:** mở app đang đóng bằng liên kết thì vào `/`. `Linking.getInitialURL()` có liên kết nhưng `getLinkingURL()` mà `expo-router` dùng trên iOS trả `null` ([expo#52832](https://github.com/expo/expo/issues/52832)). Không sửa trong template |

Chưa thử: màn lỗi (mục 5), mở liên kết khi app đang chạy, bản build thật.

Kiểm tự động sau khi sửa: test `scaffold-expo-header.test.ts` đỏ trước khi sửa. Test CLI 1875/1875 đạt (100%), test script release 36/36, lint đạt. Không đo lại coverage: `cli/src` không đổi. Vận hành: phát hành `1.0.1`; dự án đã sinh tự thêm một dòng theo `CHANGELOG`.
