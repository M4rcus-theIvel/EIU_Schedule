# Hướng dẫn build & cài đặt iOS (.ipa) miễn phí — Không cần MacBook hay tài khoản Apple Developer

`eas build -p ios` cho iPhone thật bắt buộc tài khoản Apple Developer (\$99/năm) để ký provisioning profile (còn chế độ `simulator: true` chỉ chạy trên máy ảo macOS). Giải pháp miễn phí (\$0) trên Windows gồm 2 bước:

1. **Build file `EIU-TKB-unsigned.ipa` trên GitHub Actions (`macos-15`)** — miễn phí, không cần MacBook.
2. **Sideload lên iPhone bằng Apple ID miễn phí** (Sideloadly, SideStore hoặc LiveContainer).

*(Dự án đã gắn sẵn plugin `plugins/withIosFreeSideload.js` để tự gỡ quyền `aps-environment` không tương thích Apple ID miễn phí và tắt ép ký CocoaPods khi build unsigned — app dùng thông báo nội bộ 100% nên vẫn nhắc lịch sáng `06:30` bình thường.)*

---

## Bước 1 — Build `EIU-TKB-unsigned.ipa` bằng GitHub Actions

> **Lưu ý hạn mức GitHub Actions miễn phí:**
> - **Repo Public**: Không giới hạn phút chạy macOS miễn phí. *(Trước khi push nhớ kiểm tra `git status` không bao gồm `.env` hay `credentials/` — cả hai đã nằm sẵn trong `.gitignore`.)*
> - **Repo Private**: Gói GitHub Free tặng 2.000 phút Linux/tháng, nhưng runner `macos-15` nhân hệ số **10×** (tương đương ~200 phút macOS thật/tháng, đủ ~8–10 lần build/tháng). Workflow được đặt chỉ chạy thủ công (`workflow_dispatch`) để không tốn phút ngoài ý muốn.

1. Tạo một repository mới trên GitHub rồi đẩy code lên (PowerShell):
   ```powershell
   git add -A
   git commit -m "Add free unsigned iOS IPA workflow and sideload guide"
   git remote add origin https://github.com/<tai-khoan-cua-ban>/<ten-repo>.git
   git push -u origin main
   ```
   *(Nếu repo đã có remote thì chỉ cần `git push`.)*
2. Mở repository trên trình duyệt → chọn tab **Actions** → chọn **Build Unsigned iOS IPA** ở cột trái → bấm **Run workflow**.
3. Chờ khoảng 12–15 phút cho tới khi dấu tích xanh hoàn tất → kéo xuống mục **Artifacts** → tải file **`EIU-TKB-ios-unsigned-ipa.zip`**, giải nén ra file **`EIU-TKB-unsigned.ipa`**.

---

## Bước 2 — Cài `.ipa` từ Windows lên iPhone bằng Apple ID miễn phí (\$0)

Apple ID miễn phí giới hạn **3 app hoạt động cùng lúc** và **10 App ID mỗi 7 ngày**; app ký bằng Apple ID miễn phí hết hạn sau **7 ngày** và cần làm mới (refresh). Chọn 1 trong các cách dưới đây:

### Cách A — Sideloadly *(nhanh & dễ nhất lần đầu trên Windows, ~5 phút)*
- Trang chủ: https://sideloadly.io
- Cài bản **iTunes** và **iCloud** dành cho Windows 64-bit tải trực tiếp từ Apple *(không dùng bản Microsoft Store để đủ driver kết nối USB)*.
- Cắm cáp USB kết nối iPhone với Windows → bấm **Tin cậy máy tính này**.
- Mở **Sideloadly** → kéo file `EIU-TKB-unsigned.ipa` vào → nhập **Apple ID miễn phí** *(nên dùng Apple ID phụ nếu lo ngại bảo mật)* → bấm **Start**.
- Sau khi cài xong trên iPhone:
  1. Vào **Cài đặt → Cài đặt chung → Quản lý VPN & Thiết bị** → chọn email Apple ID của bạn → bấm **Tin cậy**.
  2. (iOS 16+) Vào **Cài đặt → Quyền riêng tư & Bảo mật → Chế độ nhà phát triển (Developer Mode)** → bật và khởi động lại iPhone.
- Sideloadly hỗ trợ tự động gia hạn lại qua Wi-Fi mỗi 7 ngày khi PC đang bật.

### Cách B — SideStore *(khuyên dùng lâu dài — tự gia hạn trên iPhone KHÔNG cần PC)*
- Repo mã nguồn mở: [github.com/SideStore/SideStore](https://github.com/SideStore/SideStore)
- Thiết lập **1 lần duy nhất** trên Windows (cài SideStore bằng AltServer/Sideloadly + tạo file ghép nối USB bằng `idevice_pair` / `jitterbugpair` + bật loopback VPN `StosVPN` hoặc WireGuard theo hướng dẫn trong repo SideStore).
- Sau lần đầu, bạn mở **SideStore** ngay trên iPhone để nhập `EIU-TKB-unsigned.ipa` và bấm gia hạn 7 ngày qua Wi-Fi ở bất kỳ đâu, không cần cắm lại máy tính.

### Cách C — LiveContainer *(nếu đã hết suất 3 app của Apple ID miễn phí)*
- Repo mã nguồn mở: [github.com/LiveContainer/LiveContainer](https://github.com/LiveContainer/LiveContainer)
- Cho phép chạy nhiều file `.ipa` bên trong 1 app duy nhất (có cả bản gộp `LiveContainer+SideStore`).
- **Hạn chế kỹ thuật:** Chạy bên trong LiveContainer sẽ **tắt cơ chế đánh thức chạy ngầm `BGTaskScheduler`** của iOS khi đóng app, nên để app tự check lịch dạy bù/báo nghỉ ngầm & hẹn lịch `06:30` ổn định nhất, hãy ưu tiên cài trực tiếp qua **Cách A (Sideloadly)** hoặc **Cách B (SideStore)**.

### Ghi chú cho iPhone iOS cũ (14.0–16.6.1 / 17.0)
- Repo mã nguồn mở: [github.com/opa334/TrollStore](https://github.com/opa334/TrollStore) — nếu máy thuộc dải iOS được hỗ trợ, có thể cài vĩnh viễn không bao giờ hết hạn 7 ngày.

---

## Bước 3 — 2 lưu ý kỹ thuật riêng cho cổng trường EIU trên iPhone

### 1. Chứng chỉ SSL `GlobalSign Root R46` (chỉ cần nếu iPhone chạy iOS cũ < 18.7)
- **iOS 18.7+ / iOS 26+** đã tích hợp sẵn chứng chỉ `GlobalSign Root R46` trong hệ thống — không cần làm gì thêm.
- Nếu iPhone chạy **iOS cũ hơn 18.7** và báo lỗi kết nối HTTPS tới `aao.eiu.edu.vn`:
  1. Tải chứng chỉ gốc qua **HTTPS chính thức**: `https://secure.globalsign.com/cacert/rootr46.crt` trên Safari *(không mở link raw `.pem` trên GitHub vì GitHub trả `text/plain` nên Safari không mở hộp thoại cài đặt hồ sơ; bạn cũng có thể copy file `certs/globalsign_root_r46.pem` trong repo, đổi đuôi sang `.cer` rồi gửi qua AirDrop / ứng dụng Tệp)*.
  2. Đối chiếu vân tay **SHA-256** khớp chính xác: `4F:A3:12:6D:8D:3A:11:D1:C4:85:5A:4F:80:7C:BA:D6:CF:91:9D:3A:5A:88:B0:3B:EA:2C:63:72:D9:3C:40:C9`.
  3. Vào **Cài đặt → Đã tải về hồ sơ → Cài đặt**, sau đó bật tin cậy đầy đủ tại **Cài đặt → Cài đặt chung → Giới thiệu → Cài đặt tin cậy chứng nhận**.

### 2. Đăng nhập AAO vs Google Sign-In trên bản Sideload
- **Tài khoản / MSSV & Mật khẩu AAO**: Hoạt động **100% ngay ở lần build đầu tiên**, không phụ thuộc Bundle ID.
- **Google Sign-In trên bản Apple ID miễn phí**: Sideloadly và SideStore tự đổi hậu tố Bundle ID thành dạng `vn.edu.eiu.tkb.<team>`. File `.env` trên máy cục bộ **không được đẩy lên Git**, nên nếu không truyền biến khi build trên GitHub Actions, nút Google sẽ báo *"chưa được điền biến môi trường Google Client ID"*. Để bật Google Sign-In trên iPhone sideload, làm đủ **3 bước**:
  1. Mở app trên iPhone → bấm **`Kiểm tra cấu hình Google Sign-In trên iOS`** dưới nút Google để xem và sao chép chính xác **Bundle ID thực tế** (dạng `vn.edu.eiu.tkb.<team>`), sau đó tạo/cập nhật **iOS OAuth Client ID** trên Google Cloud Console khớp đúng Bundle ID đó.
  2. Truyền `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` (và `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` nếu cần) khi build bằng **1 trong 3 cách**:
     - Nhập trực tiếp vào ô `google_ios_client_id` khi bấm **Run workflow** trên tab Actions, **hoặc**
     - Lưu vào GitHub Repo → **Settings → Secrets and variables → Actions → Variables** (khuyến nghị), **hoặc**
     - Lưu vào **Actions → Secrets**.
  3. **Chạy lại workflow `Build Unsigned iOS IPA`** và kiểm tra mục **Google Sign-In Preflight** trong trang Summary báo `configured (valid format)` trước khi cài lại file `.ipa` mới (vì `iosUrlScheme` và Client ID được nhúng vào `Info.plist` ngay tại thời điểm build).

> *Ghi chú kiểm chứng:* Trên Windows không chạy được `pod install` / `xcodebuild` cục bộ, nên bạn cần chạy thực tế 1 lần **Run workflow** trên GitHub Actions (`macos-15`) để xác nhận toàn bộ quá trình biên dịch ra `EIU-TKB-unsigned.ipa`.
