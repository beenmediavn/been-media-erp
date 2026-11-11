# BEEN MEDIA ERP nội bộ — bản cập nhật 8.3.13 ngày 11/11/2026

Đây là bản cập nhật cho mã nguồn `beenmediavn/been-media-erp`, nhánh `main` trong ZIP anh đã gửi. Chưa triển khai lên Vercel và chưa chạy SQL trên cơ sở dữ liệu thật.

## 1. Trước khi cập nhật

1. Giữ nguyên ZIP gốc đã tải từ GitHub để có thể quay lại.
2. Trong app hiện tại, vào **Sao lưu dữ liệu**, tải bản sao lưu mới nhất. Không nhập lại bản sao lưu vào app đang dùng.
3. Mở Vercel, chọn dự án có đúng địa chỉ app anh đang sử dụng. Chụp **Settings → Git** và **Settings → Build and Deployment → Root Directory**. Kho kết nối phải là `beenmediavn/been-media-erp`, nhánh Production cần đối chiếu với `main`. Nếu Root Directory trỏ vào `BEEN_MEDIA_DEPLOY` hoặc nơi khác, dừng bước upload để xác định đúng thư mục trước.
4. Giữ nguyên cấu hình Supabase và các biến môi trường hiện tại. Không tạo dự án Supabase mới.

## 2. Cập nhật SQL trước

Trong ZIP có `UPDATE_SALARY_2026_11_11.sql`.

1. Mở **đúng dự án Supabase đang chứa dữ liệu app chính**.
2. Chọn **SQL Editor → New query**.
3. Mở file SQL bằng Notepad, sao chép toàn bộ và dán vào SQL Editor.
4. Bấm **Run**. Nếu báo lỗi, gửi ảnh lỗi trước khi tiếp tục. Không chạy các file SQL cũ khác để thử.

SQL này chỉ thêm cột thông tin phân bổ và mã chống ghi trùng vào bảng thanh toán, bổ sung cột liên kết khoản chi nếu thiếu, và tạo hàm thanh toán. Không xóa/reset dữ liệu job, nhân sự, khách, lương hay cờ mở SĐT cũ. Hàm ghi khoản thanh toán và khoản chi trong cùng một giao dịch; lỗi một bên thì cả hai không được ghi.

Có thể chạy lại file SQL này. Chỉ dùng phần cập nhật này; không chạy lại toàn bộ `SUPABASE_SCHEMA.sql`.

## 3. Upload bản cập nhật GitHub

Chỉ làm sau khi xác định đúng kho/nhánh/thư mục ở bước 1.

1. Giải nén ZIP cập nhật.
2. Mở thư mục `BEEN_MEDIA_ERP_CAP_NHAT_11_11_2026`.
3. Trên GitHub mở `beenmediavn/been-media-erp`, nhánh `main`.
4. Chọn **Add file → Upload files**.
5. Kéo **các thư mục và file bên trong** thư mục vừa giải nén vào vùng upload. Không tải nguyên ZIP và không kéo cả thư mục bao ngoài.
6. Phải thấy đường dẫn kiểu `app/salary/AdminSalaryPage.tsx`, `lib/salary-ledger.ts`, `public/sw.js`, `package.json` ở gốc kho. Các thư mục `app`, `lib`, `public` sẽ bổ sung/thay đúng file có trong gói; không xóa các file khác đang tồn tại.
7. Nhập nội dung commit: `V8.3.13 - luong theo cong da lam, lich su, SDT 48h, chi tiet thong ke` rồi **Commit changes**.
8. Nếu Vercel kết nối nhánh `main`, chờ deployment mới **Ready**. Chưa Ready thì gửi ảnh Build Logs, không tạo dự án app mới.
9. Mở lại đúng link app cũ, nhấn **Ctrl + Shift + R**. Giao diện cần hiện **V8.3.13**. Với app cài trên điện thoại, đóng hoàn toàn rồi mở lại khi có mạng.

## 4. Cách dùng phần lương mới

- Mở **Lương → chọn thợ**: mặc định **Đã làm – chưa thanh toán**, hiển thị tất cả công còn nợ từ các tháng và có tháng/ngày làm ở từng dòng.
- Chọn tháng làm để thu hẹp danh sách. Việc lọc tháng không làm mất khoản trả/ứng từ tháng khác.
- **Trả khoản này**: chỉ trả đúng dòng công đó; nhập ít hơn số nợ để trả một phần. Job nhiều buổi có công từng buổi riêng, không tự trả các buổi chưa làm.
- **Thanh toán các khoản còn nợ tháng…**: chỉ trả các khoản của tháng làm đang lọc. Bật **Tất cả tháng** để trả công nợ toàn thời gian.
- Trả đủ/đối trừ hết thì dòng biến mất khỏi mục chưa thanh toán. Xem lại tại **Đã thanh toán** hoặc **Tất cả công đã làm**, chọn tháng làm cũ.
- **Sắp tới**: các buổi chưa kết thúc, không cộng vào nợ lương. Trạng thái hoàn thành của hợp đồng không còn làm buổi tương lai bị tính công.
- **Lịch sử thanh toán**: lọc theo ngày thanh toán, xem số tiền, công đã trả, ghi chú và tạm ứng. Ngày thanh toán được lưu riêng với tháng công.
- **Lịch sử vi phạm / thưởng**: lọc theo ngày phát sinh, xem nội dung, số tiền và đã tính vào số dư hay chưa. Khoản phạt gắn một job chỉ tính một lần, kể cả job nhiều buổi.
- **Sao kê**: mặc định chỉ liệt kê công còn nợ sau đối trừ, có lựa chọn theo tháng và sao chép Zalo/Facebook. Đổi tháng sẽ cập nhật cả nội dung, tổng tiền và dữ liệu gửi/lưu.
- Số dư âm/dương vẫn mang qua kỳ sau. Khoản công 0đ không được ghi đã trả đủ.

### Khoản thanh toán cũ

Các khoản cũ chỉ lưu số tiền mà không gắn job. Bản sửa giữ nguyên chúng và đối trừ vào công cũ trước; không tự bịa lịch sử đã trả riêng job nào. Lịch sử đánh dấu đây là giao dịch đối trừ cộng dồn. Thanh toán mới lưu chính xác các công được chọn. Tạm ứng/khấu trừ có thể làm một dòng hết nợ do đối trừ, không nhất thiết có một lần chuyển tiền riêng cho dòng đó.

## 5. SĐT và ekip

- Quy tắc tự mở là **48 giờ trước giờ bắt đầu buổi được phân công**, tính theo giờ Việt Nam, qua tháng/năm vẫn hoạt động.
- Trang Việc của tôi, chi tiết Lịch và phần sao chép dùng chung quy tắc. Cờ chưa có giá trị không còn được coi là tự mở sớm.
- Phân công mới mặc định không mở sớm. Admin vẫn có thể bật mở sớm như trước.
- **Quan trọng với dữ liệu cũ:** mã nguồn cũ có nơi mặc định lưu cờ mở sớm bằng true; không phân biệt được với trường hợp Admin cố ý mở. Vì vậy bản sửa không tự đổi hàng loạt cờ này.
- Vào **Lịch công việc → Rà SĐT đang mở sớm** để xem các buổi còn xa hơn 48 giờ nhưng đang bật cờ. Với dòng không cần mở sớm, bấm **Tự mở trước 48 giờ**. Thao tác này chỉ tắt mở sớm cho đúng phân công, không xóa SĐT khách.
- Chi tiết job tài khoản thợ có **Ekip cùng làm**, gồm tên, vai trò, ngày/giờ và địa điểm theo từng buổi; đánh dấu Bạn. Không hiển thị tiền công người khác.

## 6. Thống kê tài chính

Bấm các ô Tổng giá trị job, Đã thu khách, Khách còn nợ, Cần trả thợ, Thu khác, Chi phí hoạt động, Đã trả/ứng thợ, Lợi nhuận dự kiến hoặc Dòng tiền để mở chi tiết. Danh sách dùng đúng tháng/năm đang chọn. Khách còn nợ chỉ liệt kê job còn nợ; mỗi dòng có khách/job, số đã thu và còn nợ. Bấm tên job mở chi tiết job.

Tổng các dòng phải khớp ô đã chọn. Lương còn nợ trong kỳ được lọc theo tháng làm sau khi đối trừ toàn thời gian. Lịch sử thanh toán dùng ngày giao dịch.

## 7. Kiểm tra trên app thật sau khi cập nhật

1. Đối soát một thợ có công tháng 9/10/11; job tháng 12 không được tính vào công đã làm.
2. Kiểm tra sao kê cùng thợ trước khi ghi bất kỳ khoản thanh toán thật nào. Không dùng dữ liệu thật để tạo giao dịch thử.
3. Khi trả lương thực tế, chọn một công đúng số tiền cần trả; kiểm tra số còn nợ, lịch sử và khoản chi tương ứng. Không bấm lại khi chưa rõ kết quả, hãy tải lại để xem lịch sử.
4. Kiểm tra SĐT ở cả Việc của tôi và Lịch của thợ; rà cờ mở sớm cũ bằng nút mới.
5. Kiểm tra ekip nhà trai/nhà gái, job nhiều buổi và không lộ công người khác.
6. Bấm ô Khách còn nợ, so tổng chi tiết với ô; đổi tháng/năm và thử lại.
7. Mở form tạo/sửa job: cảnh báo tổng thợ cần/còn thiếu phải còn nguyên. Bản sửa không thay phần tính cảnh báo này.

## 8. Đã kiểm thử và giới hạn

- Build production Next.js và TypeScript: đạt.
- Kiểm thử tính lương: công tương lai, qua tháng, phân bổ trả riêng, trả một phần, giao dịch cũ, phạt một lần, số dư trả dư, 0đ, job hủy/xóa/trùng và múi giờ: đạt.
- Phân trang dữ liệu trên 1.000 dòng và không dùng tổng thiếu khi lỗi phân trang: đạt.
- Kiểm thử tương tác giao diện bằng DOM mô phỏng: danh sách nợ mặc định, lọc tháng, chọn công để trả, RPC được gọi đúng công, cập nhật số dư, lịch sử, ekip và chi tiết khách nợ: đạt. Có kiểm tra thao tác rà và tắt mở sớm.
- SQL trên PostgreSQL mô phỏng PGlite: chạy lại migration, loại buổi tương lai, trả một phần, chống yêu cầu trùng, từ chối phiên thanh toán cũ và rollback khi khoản chi lỗi: đạt.
- Chưa kiểm thử trên cơ sở dữ liệu thật, Vercel thật hoặc trình duyệt/điện thoại thật. Môi trường kiểm thử không khởi chạy được Chromium; không coi DOM mô phỏng là kiểm thử trình duyệt hoàn chỉnh.
- Giữ nguyên cấu hình kết nối và mô hình đăng nhập/phân quyền hiện có. Đây không phải đợt thay kiến trúc bảo mật của hệ thống.

Nếu cần quay lại: dùng lịch sử commit GitHub/Vercel để khôi phục bản mã trước. Các cột SQL bổ sung có thể giữ nguyên; không xóa bảng hoặc nạp lại dữ liệu từ ZIP.
