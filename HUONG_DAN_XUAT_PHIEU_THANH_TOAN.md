# BEEN MEDIA ERP — Xuất phiếu thanh toán dịch vụ
## Sử dụng
- Admin (bao gồm Admin phụ): Job → Xem → Xuất phiếu thanh toán.
- Điều phối / Sale hoặc Kế toán được cấp quyền theo vai trò: Khách hàng → Xuất phiếu (chọn đúng Job nếu khách có nhiều Job). Thợ chụp, quay, editor, viewer không có nút.
- Kiểm tra bản xem trước, chọn **Tải PDF**, **Tải JPG** hoặc **In A4**. PDF và in A4 xuất tất cả trang; JPG xuất trang đang xem, dùng nút chuyển trang nếu có nhiều trang.
- Nếu cần QR: Admin mở một Job còn nợ → Xuất phiếu → QR chuyển khoản → Cài đặt; điền mã BIN ngân hàng 6 số, tên ngân hàng, số TK và chủ TK. Nhập PIN sửa/xóa để xác nhận. Cấu hình chỉ được lưu trên trình duyệt hiện tại; không ghi tài khoản ngân hàng vào bảng cài đặt đang mở của ERP. Admin cần cấu hình từng thiết bị sử dụng QR. Quét thử QR, đối chiếu tên người nhận, số tài khoản và số tiền trước khi gửi khách. QR tạo tại thiết bị, không gửi dữ liệu sang dịch vụ thứ ba; không hiện khi khách đã thanh toán đủ hoặc thừa.
- Từ hộp thoại xem 50 lần xuất gần nhất theo Job; từ Nhật ký hệ thống lọc mục Phiếu thanh toán. Nhật ký ghi yêu cầu xuất/in (không xác nhận người dùng đã lưu file hoặc máy in đã in).
## Dữ liệu
- Đọc lại Job và giao dịch trực tiếp trước khi xuất; nếu thay đổi, cập nhật bản xem trước và yêu cầu kiểm tra lại. Không tạo khoản thu, sửa Job, thay đổi lương hay thanh toán.
- Tổng hợp đồng = jobs.total_price (đã gồm extra_fee), giá trị gói = total_price - extra_fee, đã thu = deposit, công nợ = total_price - deposit. Không cộng phát sinh hai lần. Số dư âm thể hiện thanh toán thừa.
- Nếu công nợ không khớp thì chặn xuất. Nếu lịch sử thu không khớp số đã thu trên Job, thông báo chênh lệch và yêu cầu đối soát/xác nhận trước khi xuất có ghi chú chênh lệch.
- Lịch sử hiển thị ngày, loại khoản thu đã chuẩn hóa và số tiền. Không hiển thị tên thợ, lương, chi phí, lợi nhuận, ghi chú nội bộ.
- Tài liệu là phiếu đối soát thanh toán dịch vụ, không phải hóa đơn điện tử VAT.
## Triển khai
- npm ci; npm run build.
- Không cần SQL mới nếu bảng audit_logs hiện tại đã được cài đặt bằng các bản nâng cấp V8.1–V8.3. Nếu không ghi được nhật ký xuất, chức năng chặn xuất và báo lỗi thay vì báo thành công giả.
- Quyền xuất tuân theo hệ thống phân quyền trong ứng dụng hiện có. Do ERP đang dùng phiên đăng nhập localStorage và RLS anon mở, đây không phải biện pháp bảo mật cấp API; nhật ký cũng chưa chống giả mạo từ người truy cập DB. Muốn bảo mật cấp cơ sở dữ liệu cần nâng cấp đăng nhập/RLS trong một đợt riêng, không thay đổi đột ngột trên phiên bản vận hành hiện tại.
- Kiểm thử unit: node --test tests/customer-receipt.test.cjs
- Test thực tế trước khi đưa vào sản xuất: một Job còn nợ có phát sinh, một Job đã thanh toán đủ, một Job có nhiều lần thu; kiểm tra ngân hàng bằng ứng dụng ngân hàng trước khi cho khách quét. Không thực hiện chuyển khoản thử tới tài khoản mẫu.
