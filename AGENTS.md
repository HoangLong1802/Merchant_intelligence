# Hướng dẫn làm việc với Merchant Data Intelligence

## Kiến trúc

- Giữ Modular Monolith dùng Next.js App Router và TypeScript strict.
- Đặt routes và layouts trong `src/app`, UI tái sử dụng trong `src/components`, UI và logic đặc thù trong `src/features`.
- Đặt logic nghiệp vụ trong `src/services`, schema Mongoose trong `src/models`, cấu hình trong `src/config`, types và hạ tầng trong `src/types` và `src/lib`.

## Quy ước mã nguồn

- Ưu tiên Server Components. Dùng Client Components cho tương tác trình duyệt.
- Kiểm tra dữ liệu đầu vào bằng Zod tại ranh giới backend. Định nghĩa index và validation trường ngay tại schema Mongoose.
- Truy vấn đối tượng thuộc workspace theo cả ID đối tượng và workspace. Các tham chiếu liên collection cần xác nhận cùng workspace tại service.
- Dùng UI tiếng Việt, Tailwind và component shadcn/ui. Đánh dấu rõ chức năng chưa khả dụng.
- Kiểm tra `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check` và `npm run build`.

## Bảo mật và quy trình

- Bảo vệ secrets trong file môi trường đã ignore, dùng `.env.example` với giá trị minh họa. Tránh ghi URI vào log.
- Kiểm thử tự động dùng fixture độc lập. Chỉ dùng file thật hoặc Merchant thật đã được phép trong kiểm thử trực tiếp.
- Chạy Mongoose trên Node.js runtime. Bind ứng dụng vào 127.0.0.1:3000 và kiểm tra Host, Origin tại API.
- Giữ thay đổi trong phạm vi phase được giao. Đọc tài liệu trong `docs/`, xác minh các luồng bị ảnh hưởng, cập nhật tài liệu khi thay đổi hợp đồng và báo cáo các bước chưa kiểm thử.
- Công cụ chạy cục bộ, tránh kết nối hệ thống công ty hoặc triển khai công khai.

## Quy ước Axio Pilot

- Giữ mọi luồng upload và phân tích file trên localhost. Kiểm thử tự động dùng fixture hư cấu. Script đối chiếu file thật chỉ in số liệu tổng hợp.
- Trong chế độ database, truy vấn scoped theo workspace pilot. Các lượt nhập chỉ ghi dữ liệu nguồn và thêm cửa hàng mới. Dùng chỉ số bền vững để thử lại mà không ghi đè dữ liệu BD.
