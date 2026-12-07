# T26 — Kế hoạch đối chiếu đặc tả V2.0

Phụ trách: Codex. Cơ sở: fda71d5. Nguồn yêu cầu: E:/cungteamanager/CUNG_TEA_MANAGER_BUSINESS_SPEC_V2.0.md và bảng đối chiếu T25.

1. Chấm công: kiểm tra độ chính xác GPS; xử lý quên vào/ra bằng yêu cầu có duyệt; nhân viên cuối ca ghi lý do tồn đọng. Kiểm thử API, cạnh tranh và giao diện.
2. Phân quyền: thiết kế hợp đồng chung cho vai trò tùy chỉnh và quyền theo hành động; bảo đảm không tự nâng quyền và tương thích dữ liệu cũ. Kiểm thử truy cập trực tiếp API.
3. Checklist: thời hạn, ảnh minh chứng, quy trình chờ duyệt/làm lại, cảnh báo và theo dõi chung theo ca. Kiểm thử nghiệp vụ và thao tác giao diện.
4. Các module còn lại: đối chiếu từng mục T25, triển khai các yêu cầu đã chốt, giữ các mục 29 chưa quyết định; kiểm thử chức năng liên quan.
5. Chạy lint, typecheck, unit, build và E2E; ghi rõ giới hạn kiểm thử Firebase, GPS, Drive, FCM và môi trường production thật.

Không ghi đè dữ liệu production, không dùng giá trị mặc định mục 29 như quyết định cuối cùng. Thay đổi schema cần tương thích đọc dữ liệu cũ và có phương án migration trước khi kết nối dữ liệu thật.
