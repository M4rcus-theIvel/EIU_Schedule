# EIU Thời Khóa Biểu (Android & iOS)

Ứng dụng di động React Native (Expo SDK 54) kết nối trực tiếp tới Cổng thông tin đào tạo Trường Đại học Quốc tế Miền Đông (`https://aao.eiu.edu.vn`) để:

- Tự động kiểm tra thời khóa biểu ngày (môn học, phòng, cơ sở, giảng viên, link học online, **Dạy bù**, **Nghỉ học**).
- Lưu cache offline để mở xem tức thì kể cả khi mất mạng.
- Chạy ngầm định kỳ (`expo-background-task`) phát hiện **Dạy bù / Báo nghỉ / Đổi phòng–giờ** và lên lịch sẵn thông báo **tóm tắt 06:30 sáng** (đổi giờ được) cho tối đa **28 ngày có lịch học** sắp tới.
- Hỗ trợ đăng nhập **Tài khoản/Mật khẩu AAO** và **Google Sign-In gốc của hệ thống**.

> **Lưu ý về nền tảng chạy ngầm:** Hệ điều hành iOS/Android tự điều phối chu kỳ chạy ngầm theo pin & thói quen dùng máy (không cam kết đúng từng phút), nên cảnh báo thay đổi lịch có thể trễ theo chu kỳ OS. Riêng thông báo sáng 06:30 vẫn nổ đúng giờ kể cả khi tắt mạng nhờ được đặt lịch sẵn trong máy.

> **Lưu ý về chứng chỉ SSL trên Android (`v1.0.1+`):** `plugins/withEiuTlsTrust.js` nhúng chứng chỉ gốc chính hãng **GlobalSign Root R46** (`certs/globalsign_root_r46.pem`) giới hạn riêng cho `eiu.edu.vn` (`cleartextTrafficPermitted="false"`) qua Android `network_security_config.xml`, vì máy chủ `aao.eiu.edu.vn` không gửi kèm cross-certificate R3 trên đường truyền. Sau khi thay đổi plugin/cấu hình native, cần build lại APK bằng `eas build -p android --profile apk`.

## Kiểm tra cục bộ

```powershell
npm install
npm run typecheck
npm test
```

## Build file cài đặt độc lập (APK / IPA) bằng EAS Cloud

```powershell
npm install -g eas-cli
eas login

# Build APK cài trực tiếp lên Android (miễn phí)
eas build -p android --profile apk

# Build IPA cho iOS (cần tài khoản Apple Developer để ký ad-hoc/store)
eas build -p ios --profile preview
```

> **Không có MacBook & không có tài khoản Apple Developer (\$99/năm)?** Xem hướng dẫn build **`EIU-TKB-unsigned.ipa` miễn phí bằng GitHub Actions** và cài lên iPhone từ Windows qua Sideloadly / SideStore / LiveContainer tại [IOS_SIDELOAD_GUIDE.md](./IOS_SIDELOAD_GUIDE.md).

## Cấu hình Đăng nhập Google (3 bước trên Google Cloud Console)

Nếu bạn chỉ đăng nhập bằng **Tài khoản & Mật khẩu AAO** thì bỏ qua bước này (trên màn hình đăng nhập có sẵn nút mở nhanh `https://aao.eiu.edu.vn/#/forgetpass` để đặt mật khẩu AAO qua email `@eiu.edu.vn`).

1. **Tạo Project & OAuth Consent Screen** tại https://console.cloud.google.com/ (chọn External hoặc Internal, thêm scope `openid` và `https://www.googleapis.com/auth/userinfo.email`).
2. **Tạo 3 OAuth Client IDs trong CÙNG một Google Cloud Project**:
   - **Web application**: Lấy giá trị điền vào `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (bắt buộc cho Google Sign-In trên Android).
   - **Android**: Nhập Package name `vn.edu.eiu.tkb` và **SHA-1 fingerprint** lấy từ EAS (`eas credentials -p android`). *Android sẽ báo lỗi `DEVELOPER_ERROR` nếu thiếu client này trong cùng project với Web Client ID.*
   - **iOS**: Nhập Bundle ID `vn.edu.eiu.tkb`, lấy giá trị điền vào `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`.
3. **Khai báo biến môi trường khi build EAS**:
   - Với local: sao chép `.env.example` thành `.env` và điền giá trị.
   - Với EAS Cloud: tạo 2 biến `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` và `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` trên Expo Dashboard (hoặc `eas env:create`). **Lưu ý:** `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` phải có mặt *lúc build* để `app.config.js` nhúng đúng `iosUrlScheme` vào `Info.plist`.

*Lưu ý tương thích máy chủ EIU:* Cổng AAO đổi Google `accessToken` qua `POST /api/auth/login` (`username=user@gw`). Nếu máy chủ trường siết kiểm tra trường `aud` chỉ chấp nhận Client ID nội bộ của trường, app sẽ báo rõ để bạn chuyển sang đặt mật khẩu AAO qua `#/forgetpass`.
