# Sổ Nhập Hàng: hướng dẫn cài đặt

App web cài được lên điện thoại như app thật. Có:
- Nhập hàng theo lọ, cước xe, phát sinh, giá vốn từng lọ, tồn kho, công nợ NPP, tiền app giao hàng trả về.
- Đăng nhập bằng tên + mật khẩu. Chủ app tạo tài khoản cho từng người, chia 3 quyền:
  - **Chủ app**: toàn quyền, quản lý tài khoản.
  - **Quản lý**: xem mục Đơn hàng & QC, xoá số liệu.
  - **Nhân viên**: xem và ghi số liệu, không xoá được, không thấy mục Đơn hàng & QC (máy chủ cũng chặn).
- Thông báo đẩy kể cả khi tắt app (iPhone iOS 16.4 trở lên, Android), và mục Thông báo trong app: khi nhập hàng, trả nợ NPP, ghi tiền về, sản phẩm sắp hết.
- Mục **Đơn hàng & QC**: lấy đơn từ Pancake POS và chi phí từ tài khoản quảng cáo Facebook. Có số đơn, doanh thu, chi phí/đơn, ROAS, từng chiến dịch, từng nhân viên chốt đơn, và danh sách đơn thiếu thông tin.

Mọi dịch vụ dưới đây đều có gói miễn phí. Bạn tự tạo tài khoản và tự dán khoá vào **Vercel > Settings > Environment Variables**. Đừng gửi khoá cho ai, kể cả dán vào chat.

Làm lần lượt từ bước 1 đến bước 10. Bước 8 và 9 (Pancake, Facebook) làm sau cũng được.

---

## Bước 1. Supabase (nơi lưu số liệu)

1. Vào https://supabase.com, đăng nhập, bấm **New project**. Đặt tên `so-nhap-hang`, đặt mật khẩu database (ghi lại), Region chọn **Southeast Asia (Singapore)**, bấm **Create**. Đợi khoảng 2 phút.
2. Menu trái chọn **SQL Editor** > **New query**. Mở file `supabase/schema.sql`, chép toàn bộ, dán vào rồi bấm **Run**. Phải thấy "Success".
3. Bấm **New query** lần nữa, dán toàn bộ file `supabase/seed-du-lieu-cu.sql` rồi bấm **Run**. Bước này chuyển số liệu cũ của bạn sang (sản phẩm Kem vc, lần nhập 200 lọ ngày 02/12, khoản tiền về 10.000.000đ).
4. Menu trái chọn **Authentication** > **Sign In / Providers** (hoặc **Providers**):
   - **Email**: để bật.
   - Tắt **Allow new users to sign up** (để người lạ không tự đăng ký được). Tài khoản chỉ tạo từ trong app.
5. Vào **Project Settings** > **API Keys** (hoặc **API**). Ghi lại 3 thứ:
   - **Project URL** (dạng `https://xxxx.supabase.co`, nằm ở **Project Settings > Data API**)
   - Khoá **anon / public**
   - Khoá **service_role** (bấm Reveal). Khoá này là bí mật, chỉ dán vào Vercel.

## Bước 2. GitHub (nơi để mã app)

1. Vào https://github.com > **New repository**. Tên `so-nhap-hang`, chọn **Private**, bấm **Create repository**.
2. Bấm **uploading an existing file**. Giải nén file zip, kéo **toàn bộ** file và thư mục bên trong (index.html, package.json, api, src, public, supabase...) vào trang, rồi bấm **Commit changes**.

## Bước 3. Vercel (đưa app lên mạng)

1. Vào https://vercel.com, đăng nhập bằng GitHub. Bấm **Add New… > Project**, chọn repo `so-nhap-hang` > **Import**.
2. Mở **Environment Variables**, thêm từng dòng (Key = tên bên trái, Value = giá trị bạn ghi ở bước 1):
   | Key | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | Project URL |
   | `VITE_SUPABASE_ANON_KEY` | khoá anon |
   | `SUPABASE_SERVICE_ROLE_KEY` | khoá service_role |
3. Bấm **Deploy**. Xong sẽ có link dạng `https://so-nhap-hang-xxxx.vercel.app`. Đây là link app của bạn.

## Bước 4. Tạo tài khoản chủ app

Mở link app. Lần đầu app hiện **Tạo tài khoản chủ app**: điền tên, tên đăng nhập (chữ không dấu, ví dụ `lam`), mật khẩu ít nhất 6 ký tự.
Sau đó bấm ảnh của bạn ở góc trên > **Quản lý tài khoản** để tạo tài khoản cho từng người và chọn quyền.

## Bước 5. OneSignal (thông báo đẩy)

1. Vào https://onesignal.com > **New App/Website**. Đặt tên `So Nhap Hang`, chọn **Web**, bấm **Next**.
2. Chọn **Custom Code**. **Site Name**: Sổ Nhập Hàng. **Site URL**: link Vercel ở bước 3 (không có dấu `/` ở cuối). Bấm **Save**. Bỏ qua phần hướng dẫn chép mã (app đã có sẵn).
3. Vào **Settings > Keys & IDs**: ghi lại **OneSignal App ID**. Bấm **Add Key** để tạo **REST API Key**, ghi lại.
4. Quay lại Vercel > Project > **Settings > Environment Variables**, thêm:
   | Key | Value |
   |---|---|
   | `VITE_ONESIGNAL_APP_ID` | App ID |
   | `ONESIGNAL_APP_ID` | App ID (giống dòng trên) |
   | `ONESIGNAL_REST_API_KEY` | REST API Key |
   | `WEBHOOK_SECRET` | tự đặt một chuỗi dài bất kỳ, ít nhất 32 ký tự, ví dụ gõ lung tung chữ và số |
5. Vào tab **Deployments**, bấm **⋯** ở bản mới nhất > **Redeploy**.

## Bước 6. Nối Supabase với thông báo

Supabase > **SQL Editor** > **New query**, dán đoạn dưới. Thay link Vercel và chuỗi `WEBHOOK_SECRET` của bạn vào, rồi bấm **Run**:

```sql
insert into public.push_config (id, url, secret)
values (1, 'https://LINK-CUA-BAN.vercel.app/api/push', 'CHUOI-WEBHOOK_SECRET-CUA-BAN')
on conflict (id) do update set url = excluded.url, secret = excluded.secret;
```

## Bước 7. Cài app lên điện thoại và bật thông báo

- **iPhone**: mở link bằng **Safari** > nút **Chia sẻ** > **Thêm vào MH chính**. Mở app từ biểu tượng mới ngoài màn hình chính, đăng nhập, bấm ảnh của bạn > **Bật thông báo trên máy này** > **Cho phép**. Cần iOS 16.4 trở lên.
- **Android**: mở link bằng **Chrome** > menu **⋮** > **Cài đặt ứng dụng** (hoặc **Thêm vào màn hình chính**). Mở app, bấm ảnh của bạn > **Bật thông báo trên máy này**.

Mỗi người làm bước này trên máy của mình thì mới nhận được thông báo.

## Bước 8. Pancake POS (đơn hàng)

1. Vào https://pos.pancake.vn, mở cửa hàng của bạn. Nhìn thanh địa chỉ: dãy số sau `/shop/` là **mã cửa hàng** (Shop ID).
2. Vào **Cấu hình** (hoặc **Cài đặt**) > **Ứng dụng** > **API KEY** > **Tạo mới** (cần quyền quản trị cửa hàng). Chép khoá.
3. Vercel > **Environment Variables**, thêm `PANCAKE_API_KEY` = khoá vừa tạo, và `PANCAKE_SHOP_ID` = mã cửa hàng. Sau đó **Redeploy**.

## Bước 9. Tài khoản quảng cáo Facebook

Cách bền nhất là dùng "người dùng hệ thống", vì mã của nó không hết hạn.
1. Vào https://developers.facebook.com > **My Apps** > **Create App**. Chọn loại **Business** (hoặc "Khác" > Business), đặt tên `So Nhap Hang`, gắn với Business Manager của bạn.
2. Vào https://business.facebook.com/settings > **Người dùng** > **Người dùng hệ thống** > **Thêm**. Đặt tên `so-nhap-hang`, vai trò **Quản trị viên**.
3. Chọn người dùng hệ thống đó > **Chỉ định tài sản** > **Tài khoản quảng cáo** > chọn các tài khoản muốn theo dõi > bật **Xem hiệu quả** > **Lưu**.
4. Bấm **Tạo mã mới**: chọn app ở bước 1, thời hạn **Không bao giờ**, quyền tích **ads_read** > **Tạo mã**. Chép mã (bắt đầu bằng `EAA`).
5. Lấy ID tài khoản quảng cáo: mở Trình quản lý quảng cáo, trên thanh địa chỉ có `act=123456789`. Dãy số đó là ID.
6. Vercel > **Environment Variables**: `FB_ACCESS_TOKEN` = mã `EAA...`; `FB_AD_ACCOUNT_IDS` = các ID, cách nhau bằng dấu phẩy, ví dụ `123456789,987654321`. Sau đó **Redeploy**.

## Bước 10. Thử

1. Đăng nhập 2 máy bằng 2 tài khoản khác nhau, cả hai đã bật thông báo.
2. Máy A ghi một khoản tiền về. Máy B (kể cả đã tắt app) phải nhận thông báo "💰 … vừa ghi tiền về".
3. Đăng nhập bằng tài khoản chủ app hoặc quản lý, mở mục **Đơn & QC**, chọn **7 ngày**. Nếu có lỗi, ô màu vàng sẽ ghi rõ lỗi ở Pancake hay Facebook.

---

## Lỗi thường gặp

| Hiện tượng | Cách sửa |
|---|---|
| Mở app báo "chưa được nối với Supabase" | Thiếu `VITE_SUPABASE_URL` hoặc `VITE_SUPABASE_ANON_KEY` ở Vercel, thêm rồi Redeploy |
| Tạo tài khoản báo thiếu `SUPABASE_SERVICE_ROLE_KEY` | Thêm khoá service_role ở Vercel rồi Redeploy |
| Không có thông báo đẩy | Vercel > Logs: lỗi 401 là `WEBHOOK_SECRET` ở bước 6 không giống ở Vercel. Lỗi 400/403 từ OneSignal là sai App ID hoặc REST API Key. Không có dòng log nào là chưa làm bước 6. Người nhận chưa bấm "Bật thông báo" thì không nhận được. |
| iPhone không có nút bật thông báo | Phải mở app từ biểu tượng ngoài màn hình chính (cài bằng Safari), iOS 16.4 trở lên |
| Đơn & QC báo lỗi Pancake 401/403 | Khoá API sai hoặc đã bị xoá, tạo lại ở bước 8 |
| Đơn & QC báo lỗi Facebook "token" | Mã hết hạn hoặc thiếu quyền `ads_read`, tạo lại ở bước 9 |
| Đổi link Vercel | Sửa Site URL ở OneSignal, chạy lại bước 6, cài lại app trên điện thoại |

Ghi chú:
- Gói miễn phí của Supabase tạm dừng project nếu 7 ngày liền không ai dùng. Vào supabase.com bấm **Restore** là chạy lại, số liệu vẫn còn.
- Tên đăng nhập chỉ gồm chữ không dấu, số, dấu chấm, gạch ngang. Mật khẩu ít nhất 6 ký tự.
- Đơn "thiếu thông tin" là đơn thiếu một trong: tên khách, số điện thoại đúng 10 số, địa chỉ, sản phẩm, giá tiền, người chốt.
- Đơn chỉ được tính theo từng chiến dịch khi đơn trên Pancake có gắn mã quảng cáo (đơn tạo từ hội thoại có quảng cáo). Đơn không gắn mã vẫn được tính vào tổng.
