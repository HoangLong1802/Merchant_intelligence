# Scoring-v4

Scoring-v4 dùng các trọng số thử nghiệm để sắp xếp công việc BD. Không có tỷ lệ chuyển đổi bên ngoài được đưa vào Merchant.

## Điểm phù hợp và khoảng bất định

Điểm có bằng chứng bằng tổng điểm được hỗ trợ trên mẫu số cố định 100. Bằng chứng bất lợi nhận 0 điểm ở tiêu chí đã xác minh. Trọng số chưa biết vẫn nằm trong mẫu số và được cộng vào cận trên để mô tả khoảng bất định. Nếu chưa có tiêu chí nào được đánh giá, điểm được để trống. Độ đầy đủ là tổng trọng số đã biết. Khoảng giá trị là khoảng điểm theo thông tin có thể xác minh thêm, không phải khoảng tin cậy thống kê hoặc xác suất ký.

| Tiêu chí                             | Trọng số |
| ------------------------------------ | -------: |
| Phù hợp mô hình theo ngành           |       15 |
| Nhu cầu tăng trưởng đã xác minh      |       20 |
| Giá trị cho Merchant đã xác minh     |       15 |
| Phù hợp chính sách đã xác minh       |       15 |
| Nhận diện và niềm tin đã xác minh    |       15 |
| Quyền quyết định hợp tác đã xác minh |       10 |
| Rating                               |        5 |
| Review                               |        5 |

Điểm review dùng thang log `5 × min(1, log(1+n) / log(301))`. Rating được làm mượt theo `(rating × n + 3,5 × 20) / (n + 20)`, rồi đổi tuyến tính từ thang 1–5 sang 0–5 điểm. Thiếu rating hoặc số review dương thì rating chưa đủ bằng chứng. Mốc 300 review, prior 3,5 sao và sức nặng 20 review là tham số thử nghiệm. Hai tiêu chí này chỉ đo tín hiệu chất lượng và độ phổ biến.

## Tiếp cận người quyết định và ưu tiên

Điểm dữ liệu liên hệ cộng 30 cho điện thoại hoặc hotline, 25 cho Zalo, 10 cho Facebook, 5 cho email và 30 cho địa chỉ có thể dùng để gặp trực tiếp. Khi điện thoại và Zalo là cùng một đầu mối, chỉ tính điểm điện thoại. Định dạng hợp lệ và xác minh hoạt động được thể hiện riêng.

| Bằng chứng tiếp cận người quyết định            | Điểm |
| ----------------------------------------------- | ---: |
| Có người được xác minh quyền quyết định hợp tác |   30 |
| Có kênh trực tiếp của người đó                  |   25 |
| Người đó đã phản hồi                            |   15 |
| Có thể hẹn gặp trình bày dự án                  |   15 |
| Cơ cấu quyết định đơn giản đã xác minh          |   10 |
| Có địa chỉ cửa hàng hợp lệ                      |    5 |

Điểm là tổng trọng số có bằng chứng xác nhận. Độ đầy đủ là tổng trọng số các tiêu chí đã biết, gồm cả xác nhận không. Tiêu chí chưa biết được giữ là unknown. Điểm được để trống nếu chưa có bằng chứng nào. Số điện thoại, Zalo và lịch sử liên hệ chung của cửa hàng không xác nhận quyền quyết định.

Điểm ưu tiên bằng 65% điểm phù hợp SOLASO cộng 35% điểm tiếp cận người quyết định, trừ rào cản đã xác minh. Chỉ xếp hạng khi quyền quyết định đã được xác minh và có ít nhất một dữ kiện đã kiểm tra về kênh trực tiếp, phản hồi hoặc khả năng hẹn. Rào cản thời điểm, giá trị chưa rõ và năng lực trừ 3, 6 và 8 sau khi bỏ trùng. Rào cản chính sách thuộc điểm phù hợp. P1 cần điểm từ 85, độ đầy đủ bằng chứng ở mỗi chỉ số từ 80%, ít nhất năm tiêu chí phù hợp đã biết và xác nhận về nhu cầu, giá trị, quyền quyết định. Hồ sơ từ chối, không được liên hệ hoặc lưu trữ bị chặn đề xuất.

Bằng chứng BD và kết quả chấm theo quy tắc ở trên vẫn được giữ riêng trong chi tiết hồ sơ. Cập nhật bằng chứng sử dụng TypeScript.

## Điểm sơ bộ và Hybrid

Điểm sơ bộ dùng Axio. Mỗi chỉ số là trung bình có trọng số của tín hiệu quan sát được, kết hợp mốc trung tính 50 với trọng số 20. Nhóm tín hiệu thiếu được bỏ qua khi tính điểm và làm khoảng đánh giá rộng hơn. Ví dụ, số điện thoại và Zalo cho cùng một tín hiệu liên lạc. Có địa chỉ, website hay mạng xã hội chỉ là tín hiệu về đường tiếp cận. Không có tín hiệu thì để trống. Khoảng sơ bộ có biên bằng 50 nhân với phần trọng số chưa biết rồi giới hạn trong thang 0–100.

Mỗi chỉ số Hybrid bằng 40% điểm sơ bộ cộng 60% điểm bối cảnh Groq. Cận dưới và cận trên kết hợp với cùng trọng số. Nếu một nguồn chưa có điểm cho chỉ số, dùng nguồn có điểm. Thiết lập `AI_HYBRID_RULE_WEIGHT` từ 0 đến 1 để điều chỉnh. Điểm ưu tiên Hybrid bằng 65% tiềm năng ký kết cộng 35% khả năng tiếp cận khi Groq đủ căn cứ chấm cả hai và độ tin cậy ít nhất trung bình. Khi thiếu, dùng hạng đã có bằng chứng hoặc Chờ xác minh. Mức P1 cần độ tin cậy cao và thẩm quyền đã được xác minh. Điểm và khoảng là thang đánh giá hỗ trợ BD.

Groq chỉ chạy khi người dùng bấm phân tích. Payload chứa tín hiệu đã giảm định danh, trạng thái xác minh và kiến thức được phép chia sẻ. Groq tách dữ kiện khỏi giả định. Bảng, bộ lọc và Excel dùng cùng bản Hybrid khi khớp dấu vân tay dữ liệu, phiên bản kiến thức, cấu hình, model và prompt. Các phân tích cũ vẫn đọc được. Bản BD Quick Brief tóm tắt phân tích đã lưu khi đủ nội dung và vẫn dùng cache. Phiên bản trình bày Quick Brief tách khỏi phiên bản chấm điểm để giữ điểm Hybrid hiện hành.

## Kịch bản 30 ngày và hướng đánh giá sau này

Trong 30 ngày kể từ lần tiếp cận đầu, `P(ký) = P(liên hệ được) × P(quan tâm | liên hệ được) × P(ký | quan tâm)`. Các mốc trong phép tính phải cùng cửa sổ 30 ngày. Khi không có dữ liệu kỳ hạn đủ, giao diện hiện **Chưa đủ dữ liệu dự báo**. Ba tỷ lệ trong **Cài đặt** là giả định của người dùng cho một kịch bản chung, được gắn nhãn chưa hiệu chỉnh. Chúng không gán xác suất cho từng hồ sơ và không đi vào prompt Groq.

Khi có dữ liệu được phép sử dụng, tập đầu vào tối giản có thể gồm ID Merchant, mốc bắt đầu, liên hệ được, quan tâm, ký và mốc hết theo dõi. Chỉ tính tỷ lệ trên hồ sơ đã có đủ thời gian quan sát. Với nhóm ít mẫu, có thể dùng Beta–Binomial, chẳng hạn posterior mean `(s+1)/(n+2)` nếu chọn prior Beta(1,1). Khi đủ dữ liệu, dùng logistic regression làm baseline theo từng giai đoạn, chia tập theo thời gian và giữ tập đánh giá độc lập với dữ liệu huấn luyện/hiệu chỉnh. Kiểm tra Brier Score cùng biểu đồ calibration và so với baseline tỷ lệ theo giai đoạn.

Tham chiếu phương pháp gồm [HubSpot Fit và Engagement](https://knowledge.hubspot.com/scoring/understand-the-lead-scoring-tool), [HubSpot Predictive Lead Scoring](https://knowledge.hubspot.com/properties/determine-likelihood-to-close-with-predictive-lead-scoring), [Salesforce Einstein](https://help.salesforce.com/s/articleView?id=sf.einstein_sales_els_how_it_works.htm&language=en_US&type=5) và [scikit-learn Probability Calibration](https://scikit-learn.org/stable/modules/calibration.html).
