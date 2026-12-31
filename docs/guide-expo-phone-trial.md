# Hướng dẫn thử app Expo trên điện thoại (MUI-20, I18N-22)

- **Ngày tạo:** 2026-12-28
- **Trạng thái:** Đã chạy trên Android ngày 2026-12-28 (mục 9) và trên iPhone. Giữ lại cách dựng máy cho lần thử sau
- **Việc:** dòng "Thử app Expo trên máy thật" trong [`remaining-work.md`](remaining-work.md)
- **Thời gian:** khoảng 0,5 ngày, cần một điện thoại Android (tối thiểu) hoặc thêm iPhone

Thử trên **một dự án mới sinh**, không dùng dự án thật. Repo này public: không ghi IP hay tên thiết bị vào file này.

## 1. Cần có

- Máy tính: Node >= 22.22.3, pnpm, Docker.
- Điện thoại cùng mạng Wi-Fi với máy tính. Wi-Fi khách thường chặn các máy thấy nhau.
- **Expo Go** trên điện thoại, chạy được **SDK 58**.

### Cài Expo Go

Cài từ <https://expo.dev/go> (nút Android hoặc iOS). Tính đến 2026-12-28, tôi **chưa xác nhận được** bản SDK 58 đã lên Google Play và App Store hay chưa. Mở Expo Go và xem SDK được hỗ trợ. Nếu khi quét mã báo "Project is incompatible":

- Android: cài bản ở trang trên thay cho bản trên Play.
- iPhone: xem hướng dẫn ở trang trên. Nếu phải tự build (`eas go`) thì có thể cần tài khoản Apple Developer; không có thì ghi "iOS chưa thử".

## 2. Tạo dự án thử

```bash
cd ~/Dev            # thư mục ngoài repo cc-ai-stack
npx cc-ai-stack@latest init thu-expo --preset nest-next-expo-pg --yes
cd thu-expo
```

Bật hai ngôn ngữ: trong `.claude-stack/project.yaml`, thay dòng `notes: {}` bằng

```yaml
i18n:
  locales: [en, vi]
  defaultLocale: en
notes: {}
```

Rồi sinh code:

```bash
npx cc-ai-stack@latest scaffold
cp .env.example .env
pnpm install
```

## 3. Cấu hình mạng

Lấy IP trong mạng LAN của máy tính (`hostname -I`, thường là địa chỉ đầu tiên `192.168.x.x`), rồi:

```bash
echo 'EXPO_PUBLIC_API_URL=http://<IP>:3001' > apps/mobile/.env
```

Nếu cổng 5432 hoặc 5433 đã bị chiếm (`ss -ltn | grep -E ':543[23]'`), sửa trong `.env`: `DB_PORT=5442`, `DB_TEST_PORT=5443`, và đổi đúng cổng đó trong `DATABASE_URL`, `DATABASE_URL_TEST`.

Nếu máy bật `ufw`, mở tạm hai cổng **chỉ cho mạng nhà** (đổi dải cho đúng mạng của bạn):

```bash
sudo ufw allow from 192.168.0.0/24 to any port 8081 proto tcp
sudo ufw allow from 192.168.0.0/24 to any port 3001 proto tcp
```

API chạy bằng `pnpm dev` mở cho cả mạng và ai cũng tạo được tài khoản. Chỉ làm ở mạng tin cậy, dùng dữ liệu giả.

## 4. Chạy

```bash
pnpm db:up
pnpm --filter api db:deploy
```

Terminal 1:

```bash
pnpm --filter api dev
```

Trên điện thoại, mở trình duyệt vào `http://<IP>:3001/api/health`. Phải thấy `{"status":"ok","database":"up"}`. **Chưa thấy thì đừng làm tiếp**: kiểm Wi-Fi và firewall.

Terminal 2:

```bash
pnpm --filter mobile dev
```

Quét mã QR: Android quét trong Expo Go, iPhone quét bằng Camera.

## 5. MUI-20: giao diện và thao tác

Trong app, chọn "Create account" với `thu@example.test` và mật khẩu `mat-khau-thu-123`.

Ghi Đạt / Lỗi / Chưa thử vào cột Android và iOS.

| # | Làm gì | Mong đợi | Android | iOS |
|---|---|---|---|---|
| 1 | Bấm "Create account" khi ô còn trống; nhập email sai; mật khẩu 3 ký tự | Lỗi hiện cạnh đúng ô | | |
| 2 | Chạm vào ô mật khẩu khi bàn phím đang mở | Bàn phím không che ô đang nhập và nút chính; cuộn được | | |
| 3 | Bấm nút đăng nhập hai lần thật nhanh | Chỉ đăng nhập một lần, không lỗi | | |
| 4 | Thêm item bằng nút "Add", rồi bằng phím "Done" trên bàn phím | Item hiện ra, ô được xoá | | |
| 5 | Bật chế độ tối **khi app đang mở**, rồi tắt | Nền, chữ, ô nhập, header, thanh trạng thái đổi theo; chữ và viền đọc được | | |
| 6 | Đặt cỡ chữ lớn nhất của máy, xem màn đăng nhập và danh sách | Không chữ nào bị cắt hay chồng; nút vẫn bấm được | | |
| 7 | Xem phần đầu và đáy màn hình (tai thỏ, thanh điều hướng, vuốt về) | Không bị che; thanh email và "Sign out" nằm trên vùng cử chỉ | | |
| 8 | Bật TalkBack (Android) hoặc VoiceOver (iOS), vuốt qua màn đăng nhập | Đọc đúng tên ô, nút, tiêu đề; thứ tự hợp lý | | |
| 9 | Vẫn bật trình đọc: gây lỗi nhập, rồi thêm item | Lỗi được đọc; có thông báo "Item added." | | |
| 10 | Nạp 25 item (lệnh bên dưới), kéo danh sách xuống để tải lại, bấm "Load more" | Có 20 item rồi thêm phần còn lại, không trùng | | |
| 11 | Đóng hẳn app, mở lại | Vẫn đăng nhập | | |
| 12 | Để app hơn 15 phút, rồi thêm item | Thêm được, không bị đăng xuất (token được gia hạn) | | |
| 13 | Dừng API (Ctrl+C ở terminal 1), kéo để tải lại | Sau tối đa khoảng 30 giây hiện "Could not reach the API." và nút thử lại | | |
| 14 | Bật lại API, bấm "Try again" | Danh sách trở lại | | |
| 15 | Trên điện thoại mở liên kết `exp://<IP>:8081/--/khong-co` | Màn "Page not found", bấm link về được | | |
| 16 | "Sign out", đóng app, mở lại | Vẫn ở màn đăng nhập | | |

Nạp 25 item cho case 10 (chạy trên máy tính, trong thư mục dự án):

```bash
API=http://localhost:3001
TOKEN=$(curl -s -X POST $API/api/auth/login -H 'content-type: application/json' -H 'x-auth-mode: token' \
  -d '{"email":"thu@example.test","password":"mat-khau-thu-123"}' \
  | node -pe 'JSON.parse(require("fs").readFileSync(0)).accessToken')
for i in $(seq 1 25); do
  curl -s -o /dev/null -w '%{http_code} ' -X POST $API/api/items -H 'content-type: application/json' \
    -H "authorization: Bearer $TOKEN" -d "{\"title\":\"Muc thu $i\"}"
done; echo
```

Phải in 25 lần `201`.

### Màn lỗi (tuỳ chọn)

Thêm tạm dòng `throw new Error('thu man loi');` vào đầu hàm `Items` trong `apps/mobile/src/items/items-screen.tsx`. Đóng hộp báo lỗi của chế độ dev. Mong đợi: màn "Something went wrong" và "Try again", **không lộ** chữ `thu man loi` trên màn đó. Xoá dòng vừa thêm.

## 6. I18N-22: ngôn ngữ, số nhiều, ngày, số

### 6.1. Đổi ngôn ngữ máy

Đổi ngôn ngữ của **cả điện thoại** rồi quay lại app.

| # | Ngôn ngữ máy | Mong đợi | Android | iOS |
|---|---|---|---|---|
| 17 | Tiếng Việt | Mọi chữ tiếng Việt, gồm lỗi nhập và màn đăng nhập; không còn key kiểu `items.add` | | |
| 18 | English | Mọi chữ tiếng Anh | | |
| 19 | Ngôn ngữ app không có (ví dụ Français) | Hiện tiếng Anh, không trống, không crash | | |
| 20 | Đổi ngôn ngữ **khi app đang mở** (Android) | Chữ đổi theo, không cần cài lại | | — |

Chọn ngôn ngữ riêng cho app trong cài đặt máy chỉ có ở bản build, **không thử được trong Expo Go**.

### 6.2. Số nhiều, ngày, số trên Hermes

App sinh ra chưa hiện ngày, số hay câu số nhiều nào, nên cần một component tạm. Tạo `apps/mobile/src/i18n/probe.tsx`:

```tsx
// Temporary: what Hermes does with plurals, dates and numbers. Delete after the trial.
import './plural';
import { useLocales } from 'expo-localization';
import { createFormatter, createTranslator } from 'use-intl/core';
import { Text } from '../components/ui/text';
import { pickLocale } from '.';

const messages = { probe: { items: '{count, plural, =0 {0: none} one {# item (one)} other {# items (other)}}' } };

export function Probe() {
  const locale = pickLocale(useLocales());
  const t = createTranslator({ locale, messages });
  const format = createFormatter({ locale, timeZone: 'Asia/Ho_Chi_Minh' });
  return (
    <Text>
      {[
        `locale: ${locale}`,
        ...[0, 1, 2].map((count) => t('probe.items', { count })),
        format.number(1234567.89),
        format.dateTime(new Date('2026-03-04T05:06:00Z'), { dateStyle: 'full', timeStyle: 'short' }),
      ].join('\n')}
    </Text>
  );
}
```

Trong `apps/mobile/src/items/items-screen.tsx` thêm dòng `import { Probe } from '../i18n/probe';`, và `<Probe />` ngay dưới `<Screen>`. Đăng nhập lại rồi xem.

Kết quả tham chiếu chạy bằng Node trên máy tính:

| Dòng | `en` | `vi` |
|---|---|---|
| 0 | `0: none` | `0: none` |
| 1 | `1 item (one)` | `1 items (other)` (đúng, tiếng Việt không có dạng số ít) |
| 2 | `2 items (other)` | `2 items (other)` |
| Số | `1,234,567.89` | `1.234.567,89` |
| Ngày | `Wednesday, March 4, 2026 at 12:06 PM` | `lúc 12:06 Thứ Tư, 4 tháng 3, 2026` |

| # | Mong đợi trên điện thoại | Android | iOS |
|---|---|---|---|
| 21 | Không crash, không báo thiếu `Intl.PluralRules`; ba dòng số nhiều đúng như bảng | | |
| 22 | Dấu phân cách số đúng theo ngôn ngữ | | |
| 23 | Ngày đúng ngôn ngữ, đúng 12:06 ngày 4/3/2026. Cách viết có thể khác Node một chút; chép lại nguyên văn | | |

## 7. Dọn dẹp

```bash
cd ~/Dev/thu-expo
docker compose down
sudo ufw delete allow from 192.168.0.0/24 to any port 8081 proto tcp
sudo ufw delete allow from 192.168.0.0/24 to any port 3001 proto tcp
```

Dừng hai terminal. Thư mục `thu-expo` xoá lúc nào tuỳ bạn.

## 8. Gửi lại kết quả

- Model máy, phiên bản Android hoặc iOS, phiên bản Expo Go.
- Số case Đạt / Lỗi / Chưa thử.
- Mỗi lỗi: số case, làm gì, thấy gì, ảnh chụp nếu có. Dòng ngày thực tế của case 23.

Mỗi lỗi sẽ được viết test tái hiện trong repo này rồi mới sửa.

**Chưa gồm trong lần thử này:** bản build thật (EAS), Sentry native, chọn ngôn ngữ riêng cho app.

## 9. Kết quả lần thử 2026-12-28

**Bổ sung:** case 21 đạt trên điện thoại Android sau khi sửa (`1 items (other)`). Trên iPhone: các case đạt, trừ liên kết sâu khi app đang đóng ([expo#52832](https://github.com/expo/expo/issues/52832)) và header che màn hình trên iOS 26 (đã sửa); chi tiết: `git show 3255408:docs/guide-expo-ios-trial.md`.

Android, Expo Go, dự án sinh bằng `cc-ai-stack` `0.15.0` (`nest-next-expo-pg`, `en` và `vi`).

| Case | Kết quả |
|---|---|
| 1–16 (MUI-20) | Đạt, người dùng xác nhận |
| 17–20 | Đạt |
| 21 | **Lỗi:** ở `vi`, số 1 chọn dạng `one` thay vì `other` |
| 22, 23 | Đạt, có ảnh chụp cả `en` và `vi` |
| Màn lỗi | Chưa thử |

**Nguyên nhân case 21:** dữ liệu `vi` của `@formatjs/intl-pluralrules` sai. Thử bằng Node, các bản 7.1.2, 7.2.0, 7.2.2 và 8.0.0 (bản app đang ghim) đều trả `one` cho 0 và 1, trong khi `Intl` của Node trả `other`. Trong `en`, `ja`, `id`, `th`, `zh`, `fr`, `de` đã so, chỉ `vi` lệch.

**Ảnh hưởng:** chỉ app Expo, và chỉ khi một câu tiếng Việt có nhánh `one` khác nhánh `other`. App vừa sinh chưa có câu số nhiều nào.

**Đã sửa:** `src/i18n/plural.ts` của template ghi đè quy tắc `vi`. Test tái hiện ở `i18n.test.tsx` (case I18N-22) đỏ trước khi sửa, sau sửa 9/9 đạt trong dự án thử.

## 10. Kết quả lần thử 2026-12-29 (đổi ngôn ngữ, danh sách tự cập nhật)

Android 16, Expo Go, dự án sinh bằng `cc-ai-stack` `1.1.0` (`nest-next-expo-pg`, `en` và `vi`, `backend.api: [rest, realtime]`). Người dùng thao tác và xác nhận; item được thêm từ máy tính.

| Case | Kết quả |
|---|---|
| Đổi ngôn ngữ bằng nút trên header | Đạt |
| MS-01: mở lại app vẫn giữ ngôn ngữ đã chọn | Đạt |
| MS-02: "theo máy" thì đổi theo ngôn ngữ máy | Đạt |
| Danh sách tự cập nhật khi app đang mở | Đạt |
| RT-21: thêm lúc app ở nền, mở lại thì có | Đạt |
| Thêm lúc tắt Wi-Fi, bật lại thì tự hiện | Đạt |
| MS-05: TalkBack; iPhone | Chưa thử |

Để dựng dự án có hai phần này, ngoài mục 2 còn thêm `- realtime` dưới `backend.api` trước khi chạy `scaffold`.

## 11. Kết quả lần thử 2026-12-31 (iPhone, trình đọc màn hình, màn lỗi)

Người dùng thao tác và xác nhận. Chưa ghi lại model máy và phiên bản Expo Go.

| Case | Android | iOS |
|---|---|---|
| Đổi ngôn ngữ bằng nút, MS-01, MS-02 | (đã đạt ở mục 10) | Đạt |
| Danh sách tự cập nhật, RT-21, mất Wi-Fi | (đã đạt ở mục 10) | Đạt |
| MS-05: TalkBack, VoiceOver | Đạt | Đạt |
| Màn lỗi | Đạt | Đạt |
| Liên kết `/--/khong-co` | Đạt | Đạt ở lần thử lại (xem dưới) |
| Bản build | Chưa thử | Chưa thử |

**Liên kết sâu trên iOS:** lần đầu không đạt. Thử lại cùng ngày trên `thu-expo-2` thì màn "Page not found" hiện đúng, cả khi app đang mở và khi đã đóng hẳn. Lỗi cũ [expo#52832](https://github.com/expo/expo/issues/52832) đã đóng, bản sửa nằm ở Expo Go ([expo#52992](https://github.com/expo/expo/pull/52992)); không ghi lại phiên bản Expo Go nên chưa khẳng định nhờ bản nào.

Expo Go đang đăng nhập tài khoản thì Expo CLI trên máy tính phải đăng nhập cùng tài khoản (`npx expo login`), nếu không app báo lỗi khi mở dự án.
