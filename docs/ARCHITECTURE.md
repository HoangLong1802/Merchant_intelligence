# Kiến trúc

Merchant Data Intelligence là Modular Monolith dùng Next.js App Router. Server Components tải dashboard, danh sách và chi tiết. Client Components quản lý import, phân tích theo đợt, tải Excel và thao tác clipboard.

| Thư mục                               | Trách nhiệm                                                       |
| ------------------------------------- | ----------------------------------------------------------------- |
| `src/app`                             | Layout, trang, API nhập dữ liệu trên Node.js runtime              |
| `src/components`                      | Shell và component shadcn/ui                                      |
| `src/features/import`                 | Parse, ánh xạ, chuẩn hóa, tính nghi trùng và giao diện nhập       |
| `src/features/merchants`              | Bộ lọc, bảng, thẻ, kiểu danh mục và tổng hợp dashboard            |
| `src/services`                        | Cô lập chế độ chạy, scope workspace, đọc MongoDB và lưu lượt nhập |
| `src/models`, `src/lib`, `src/config` | Schema, index, kết nối và biến môi trường                         |
| `scripts`, `tests`, `docs`            | Công cụ cục bộ, kiểm thử và tài liệu                              |

Mọi trang nghiệp vụ dùng workspace pilot trong `merchant_crm_pilot` trên Atlas. Các trang hiển thị trạng thái trống khi chưa có bản ghi và báo lỗi nếu MongoDB không sẵn sàng. Fixture kiểm thử nằm ngoài luồng vận hành.

Bộ lọc, trang và chế độ xem nằm trong URL. Trong database mode, bộ lọc và phân trang dùng truy vấn MongoDB với thứ tự tên và ID ổn định. Tìm kiếm chuỗi con chuẩn hóa tiếng Việt trên bản ghi đã nhập. Các bản ghi cũ chưa có trường search dùng tên gốc làm fallback.

Import đọc file đính kèm qua API cùng nguồn. Sau xác nhận, backend đọc và kiểm tra lại file thay vì nhận dữ liệu đã chuẩn hóa từ trình duyệt. Chỉ batch hoàn tất được đưa vào danh sách và dashboard. Một tiến trình ứng dụng xử lý một lượt ghi cùng lúc. ID xác định và thao tác insert-only cho phép thử lại cùng file, mapping và quyết định mà vẫn giữ dữ liệu BD.
