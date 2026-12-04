# Merchant Data Intelligence

Công cụ cá nhân cho BD dùng MongoDB Atlas `merchant_crm_pilot`.

## Chạy trên Windows

Dùng Node.js 24 LTS từ 24.12 hoặc Node.js 26 LTS. Giữ `MONGODB_URI` và đặt khóa Groq Free trong `GROQ_API_KEY` của `.env.local`. Xem `.env.example` để kiểm tra cấu hình AI.

```powershell
Set-Location C:\CRM
npm.cmd ci
npm.cmd run db:check
npm.cmd run dev
```

Mở [Merchant Data Intelligence](http://127.0.0.1:3000). `db:init` chỉ cần khi khởi tạo workspace hoặc collection và index còn thiếu.

## Sử dụng

1. **Nhập dữ liệu** dùng XLSX/CSV từ nguồn bạn được phép sử dụng. Rà soát ánh xạ, cảnh báo và trùng lặp trước khi xác nhận. Hệ thống giữ thông tin đã xác minh, bổ sung trường trống và ghi nhận lịch sử nhập.
2. **Database** cho phép phân tích từng dòng hoặc tối đa 10 dòng theo đợt, lọc theo tiềm năng ký kết, khả năng tiếp cận và độ ưu tiên. Bảng, chi tiết và Excel chọn cùng một điểm sơ bộ từ Axio hoặc điểm Hybrid còn hiệu lực. Điểm dữ liệu liên hệ đo độ đầy đủ và định dạng kênh. Điểm và độ đầy đủ của bằng chứng BD vẫn có trong hồ sơ. Đánh giá tiếp cận trên bảng có thể dùng tín hiệu sơ bộ hoặc bối cảnh Groq. Hồ sơ chưa đủ căn cứ xếp hạng hiện Chờ xác minh. Tư vấn AI cũ vẫn xem được và có nhãn phiên bản.
3. **Xuất Excel** hỗ trợ toàn bộ, bộ lọc hiện tại hoặc các dòng đã chọn. File chứa thông tin cửa hàng để nhận diện, nhóm kênh, điểm, cách tiếp cận và hướng tư vấn. Số liên hệ, email, URL, địa chỉ chi tiết và dữ liệu nguồn không nằm trong file. Chỉ chia sẻ dữ liệu mà bạn có quyền chia sẻ.
4. **Cài đặt** hiển thị kết nối, hạn mức Groq và kiến thức SOLASO. Chỉ bật chia sẻ nội dung đã được phép gửi.

Trong **Database**, chọn tỉnh, quận cũ, phường hoặc tuyến đường từ dropdown. Gõ có dấu hoặc không dấu và chọn nhiều giá trị để bảng tự cập nhật. **Bộ lọc nâng cao** gồm ngưỡng điểm, ngày nhập và trạng thái AI. **Chọn tất cả theo bộ lọc** lấy kết quả qua mọi trang. AI xử lý tối đa 10 hồ sơ mỗi đợt và dừng khi chạm quota. **Xuất theo bộ lọc** lấy đúng tập kết quả.

Điểm sơ bộ từ Axio do TypeScript tính khi nhập hoặc bổ sung dữ liệu. Điểm Hybrid mặc định kết hợp 40% điểm sơ bộ và 60% điểm bối cảnh Groq. Có thể đặt `AI_HYBRID_RULE_WEIGHT` trên server. Hồ sơ có tư vấn cũ sẽ hiển thị điểm sơ bộ đến khi có lượt phân tích Hybrid hợp lệ. Bấm tên Merchant để mở Drawer và xem tín hiệu chấm điểm, cập nhật bằng chứng người quyết định, xem kết quả đã lưu hoặc phân tích AI theo nhu cầu. Mở bảng, tải lại trang và lọc dữ liệu không gọi Groq. Trên điện thoại, mở **Xem nhanh** để đọc BD Quick Brief, sao chép nội dung hoặc chuyển sang Gọi điện, Zalo và Google Maps. Trên desktop, bảng cho chọn 10, 25, 50 hoặc 100 Merchant mỗi trang.

Tại chi tiết Merchant, mở **Chỉnh địa chỉ chuẩn hóa** để điền thông tin còn thiếu. Địa chỉ Axio gốc vẫn được giữ lại. Chạy `npm.cmd run db:backfill-geography` một lần khi nâng cấp database hiện có. Lệnh tạo index và cập nhật địa lý cho hồ sơ chưa có trường này.

Local chạy tại 127.0.0.1. Demo Render dùng Basic Auth và database riêng; xem [hướng dẫn triển khai](./docs/DEPLOYMENT.md) để cấu hình GitHub Private và hosting.

## Kiểm tra

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run format:check
npm.cmd run build
npm.cmd run test:browser
```

Browser smoke mặc định chỉ xem trước fixture. Dùng `CRM_BROWSER_REPLAY_AXIO` với đường dẫn file đã xác minh từng nhập để kiểm tra replay. Dùng `CRM_BROWSER_APPROVED_MERCHANT_CODE` để kiểm tra hồ sơ, tư vấn đã lưu và Excel. Chỉ bật `CRM_BROWSER_CALL_ANALYST=1` khi cần kiểm thử lượt phân tích thật.
