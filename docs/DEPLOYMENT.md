# Triển khai

## GitHub Private

Repository [Merchant_intelligence](https://github.com/HoangLong1802/Merchant_intelligence) đã được xác nhận là **Private** và đang rỗng. `.gitignore` loại trừ `.env.local`, `local-data/`, file CSV/XLS/XLSX, `node_modules/` và `.next/`; chỉ `.env.example` được phép theo dõi trong nhóm file môi trường.

Không đưa MongoDB URI, Groq API Key hay mật khẩu demo vào source, commit, log hoặc ticket. `.env.example` chỉ chứa giá trị trống và mặc định database local. Xem danh sách file staged trước mỗi commit để đảm bảo dữ liệu merchant và Axio không được thêm vào.

## Render Free

`render.yaml` tạo Node web service trên Free tại Singapore. Render cấp `PORT` và `RENDER_EXTERNAL_HOSTNAME`; script `start:render` bind `0.0.0.0` và Next.js đọc cổng từ `PORT`.

Trên Render, proxy yêu cầu HTTP Basic Auth cho mọi route, gồm API và trang. Thiếu host hoặc thông tin đăng nhập sẽ bị chặn; host/origin chỉ chấp nhận hostname HTTPS của service. Local development không yêu cầu thông tin demo và tiếp tục bind `127.0.0.1:3000`.

Blueprint yêu cầu nhập `MONGODB_URI`, `GROQ_API_KEY`, `DEMO_USERNAME` và `DEMO_PASSWORD` trong dashboard. Không lưu chúng vào YAML hoặc GitHub. Database phải là Atlas riêng `merchant_crm_demo` trên host Atlas được ứng dụng cho phép; URI phải trỏ đúng database đó. Cấp cho database user quyền tối thiểu trên database demo, không dùng URI chứa dữ liệu production.

Database demo mới cần được khởi tạo một lần bằng `npm run db:init` với `MONGODB_URI` và `MONGODB_DATABASE=merchant_crm_demo` đã được đặt cục bộ trong môi trường an toàn. Lệnh này tạo collection/index còn thiếu và workspace nếu chưa có; không xóa collection hoặc reset dữ liệu. Không tự động chạy lệnh này trên database hiện tại. Chỉ nhập fixture giả trong `local-data/sandbox-fixtures/` hoặc dữ liệu đã được phép chia sẻ.

Render Free có thể tạm ngừng service khi không hoạt động; request đầu sau thời gian ngủ có thể khởi động chậm. Sau khi tạo service từ Blueprint và nhập Environment Variables, kiểm tra `/` và API bằng tài khoản demo; không chia sẻ mật khẩu trong chat.
