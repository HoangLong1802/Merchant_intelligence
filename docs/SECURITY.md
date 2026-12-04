# Bảo mật

- Local chạy tại `http://127.0.0.1:3000`. Demo Render chỉ chấp nhận hostname service, HTTPS Origin khớp hostname và yêu cầu Basic Auth cho mọi route, gồm API.
- MongoDB URI và Groq API Key chỉ đọc ở server. Giữ bí mật và file nguồn trong vùng đã ignore. Atlas chỉ dùng `merchant_crm_pilot` local hoặc database tách biệt `merchant_crm_demo` trên Render, với TLS xác thực.
- Dữ liệu Merchant gửi Groq là tín hiệu được chuẩn hóa, gồm các chỉ dấu như có kênh liên hệ, ngành, vùng và rating. Giá trị số điện thoại, email, địa chỉ, URL và dữ liệu nguồn không đi vào prompt. Chỉ bật chia sẻ kiến thức SOLASO đã được phép sử dụng.
- Excel xuất dùng danh sách trường cố định. Nội dung chứa dấu hiệu thông tin liên hệ được bỏ qua trong các trường văn bản tự do. Quyền chia sẻ dữ liệu được quản lý bên ngoài công cụ.
- Kiểm thử mặc định dùng fixture độc lập và chỉ xem trước trên trình duyệt.
