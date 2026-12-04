# MongoDB

Lưu URI Atlas CRM trỏ đến `merchant_crm_pilot` trong `.env.local`. Đây là database duy nhất ứng dụng cho phép kết nối.

Chạy `npm.cmd run db:check` để ping và `npm.cmd run db:init` để tạo các collection rỗng và index còn thiếu. Khởi tạo có thể chạy lại và giữ các index hiện có. Nếu có định nghĩa xung đột hoặc dữ liệu trùng key, kiểm tra xung đột trước khi chạy lại. Script khởi tạo cần quyền tạo collection và index. Ứng dụng tắt tự động tạo collection và index.

| Collection     | Validation chính                                         | Index                                                                |
| -------------- | -------------------------------------------------------- | -------------------------------------------------------------------- |
| users          | Workspace, email, vai trò manager hoặc bd                | Workspace + email duy nhất                                           |
| workspaces     | Tên và slug                                              | Slug duy nhất                                                        |
| merchants      | Workspace, mã, tên, ngành, khu vực, trạng thái           | Workspace + mã duy nhất, workspace + trạng thái + thời gian cập nhật |
| activities     | Cửa hàng, người thực hiện, loại và thời điểm             | Workspace + cửa hàng + thời điểm                                     |
| import_batches | Nguồn, trạng thái và số dòng                             | Workspace + thời điểm tạo                                            |
| raw_leads      | Batch, số dòng dương, tên và trạng thái                  | Workspace + batch + số dòng duy nhất                                 |
| assignments    | Cửa hàng, người được giao, người phân công và trạng thái | Một phân công active mỗi cửa hàng, tra cứu theo người được giao      |
| follow_ups     | Cửa hàng, người phụ trách, hạn và trạng thái             | Workspace + người phụ trách + trạng thái + hạn                       |
| kpi_targets    | Nhân viên, chỉ số, kỳ hợp lệ và mục tiêu nguyên          | Workspace + nhân viên + chỉ số + đầu kỳ duy nhất                     |
| data_costs     | Batch, chi phí nguyên VND không âm, thời điểm và nguồn   | Workspace + thời điểm, workspace + batch                             |
| audit_logs     | Người thực hiện, hành động, đối tượng và thời điểm       | Workspace + thời điểm, workspace + loại đối tượng + ID + thời điểm   |

Các validation trong Phase 01 áp dụng tại Mongoose. Index duy nhất được MongoDB thực thi sau khi khởi tạo. Ràng buộc tham chiếu và tính toàn vẹn liên collection sẽ thuộc các service nghiệp vụ.

## Bổ sung Phase 02

Pilot dùng workspace `axio-local-pilot` cho công cụ cá nhân. Phase 02 ban đầu dùng MongoDB Local. Phase 02.1 bổ sung Atlas CRM làm đích triển khai, với cấu hình ở cuối tài liệu.

- `merchants.axio` giữ các trường đã chuẩn hóa. Điện thoại là string, rating và tọa độ là number, số review là số nguyên không âm. Các trường nghiệp vụ như trạng thái và phân công vẫn tách riêng.
- `raw_leads` giữ giá trị nguồn dạng mảng theo thứ tự header, số dòng, cảnh báo, nhóm liên quan và ID cửa hàng nếu đã tạo. XLSX giữ giá trị hiển thị hoặc đích hyperlink cho ô liên kết. CSV giữ giá trị ô sau khi bỏ cú pháp phân tách. File nhị phân gốc không được lưu vào MongoDB.
- `import_batches` giữ sheet, header, mapping, fingerprint, trạng thái và thống kê. Index duy nhất chống nhập lại cùng nội dung trong một workspace. Bản ghi batch lỗi không xuất hiện trong danh mục. Thử lại bằng cùng file, mapping và lựa chọn.
- Index MongoDB gồm workspace + tên + ID, workspace + batch, workspace + ngành hàng + tên và các dấu hiệu trùng theo workspace. Tìm kiếm không dấu dùng chuỗi đã chuẩn hóa, truy vấn chuỗi con có thể quét các bản ghi trong workspace.
- Dùng chung số điện thoại hoặc gần tọa độ chỉ tạo cảnh báo. Nếu người dùng chọn giữ, app tạo bản ghi riêng và đánh dấu cần xác minh. App không sáp nhập hoặc cập nhật cửa hàng đã tồn tại.

Độ đầy đủ dashboard là tỷ lệ có dữ liệu trên sáu trường. Số lead hợp lệ là các dòng có tên, không có cảnh báo và không có dấu hiệu trùng. Một dòng có thể xuất hiện đồng thời trong nhóm nghi trùng và nhóm thiếu hoặc sai.

## Vận hành Atlas

- `db:init` xác minh workspace, collection và index mà không reset dữ liệu. Schema từ các phase trước vẫn có thể đọc lại.
- Import lưu batch, raw lead trong phạm vi nguồn được sử dụng, Merchant và sự kiện audit trong cùng giao dịch. Fingerprint bao phủ header và ô dữ liệu để nhập lại an toàn.
- AI lưu tư vấn và chi tiết chấm điểm vào `merchant_ai_analyses`. Hồ sơ cũ vẫn đọc được tư vấn. Bảng chỉ dùng điểm Hybrid khớp dữ liệu và bối cảnh hiện tại.
- `merchants.geography` lưu địa chỉ gốc, các phần đã nhận diện, tọa độ và khóa tìm kiếm không dấu. Index theo workspace và từng khóa tỉnh, quận, phường, đường. Khóa địa giới cũ và mới được lưu theo nhãn nguồn khi có đủ căn cứ. Thành phố Hồ Chí Minh có bổ sung danh mục cấp xã theo Nghị quyết 1685/NQ-UBTVQH15 để nhận diện tên không kèm tiền tố. Tên mơ hồ hoặc thiếu căn cứ để trống. Backfill bổ sung trường địa lý vào hồ sơ hiện có và giữ các chỉnh sửa thủ công.
- Phiên bản địa lý ghi nguồn và độ tin cậy. Bảng đối chiếu phường mới dùng địa bàn gốc của [Nghị quyết 1685/NQ-UBTVQH15](https://tphcm.baochinhphu.vn/danh-sach-chinh-thuc-168-phuong-xa-cua-tphcm-sau-sap-xep-101250617000144317.htm). Phường thuộc nhiều quận cũ chỉ giữ quận khi có căn cứ từ địa chỉ gốc hoặc chỉnh sửa thủ công.
- Scoring-v4 lưu độ phù hợp SOLASO, điểm dữ liệu liên hệ, điểm tiếp cận người quyết định, độ đầy đủ bằng chứng, trạng thái xác minh và điểm ưu tiên trên Merchant. Bản ghi xác minh có phiên bản cập nhật để tránh ghi đè khi chỉnh sửa đồng thời. Dùng `npm.cmd run db:backfill-scoring` để cập nhật hồ sơ và đánh dấu tư vấn cũ. Backfill không gọi Groq. `preliminaryScores` lưu điểm Axio. `hybridScores` lưu bản tổng hợp gần nhất kèm dấu vân tay và phiên bản bối cảnh. `merchant_ai_analyses` giữ từng phân tích, điểm Groq và điểm tổng hợp, kể cả khi không còn hiện trên bảng.
