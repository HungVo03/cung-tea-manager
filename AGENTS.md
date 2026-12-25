# Quy tắc làm việc với Cưng Tea Manager

- Gắn một Task ID và một AI phụ trách chính cho mỗi nhiệm vụ. Xác định phạm vi file trước khi sửa.
- Thư mục làm việc chính duy nhất là `E:\cungteamanager`. Thực hiện mọi thay đổi trực tiếp trong thư mục này.
- Không tạo thêm bản sao repository, checkout hoặc Git worktree, trừ khi người dùng yêu cầu rõ ràng.
- Kiểm tra trạng thái Git trước khi sửa, giữ nguyên các thay đổi có sẵn và không tự ý push trực tiếp lên `main`. Giữ thay đổi ngoài phạm vi của tác vụ cho người đang phụ trách.
- GitHub Issues là nguồn trạng thái chính khi nhóm kết nối GitHub. Dùng docs/TASKS.md làm backlog khởi tạo hoặc khi làm ngoại tuyến.
- Bảng theo dõi và bàn giao: https://docs.google.com/spreadsheets/d/1KuXOHI_IKefyN5k9SwI_XuYphohI4bbjQ0FohKZ3Veo/edit. Trước khi bắt đầu, đọc các tab «Danh sách việc» và «Ghi chú», đối chiếu với GitHub Issues, docs/HANDOFF.md và trạng thái Git thực tế.
- Khi kết thúc hoặc chuyển giao, cập nhật Task ID, trạng thái, người phụ trách, kết quả thực tế, phần chưa hoàn thành và bước tiếp theo vào bảng nếu có quyền; ghi nhánh và commit, nêu rõ nếu nhánh chưa được push. Nếu không truy cập được bảng, ghi thông tin trong docs/HANDOFF.md và báo lại.
- Bảng trên chỉ theo dõi tiến độ, không phải database. Không ghi khóa, token, mật khẩu hay dữ liệu nhạy cảm vào bảng hoặc tài liệu.
- Thống nhất thay đổi hợp đồng API trước khi nhiều AI tiếp tục phát triển. Duy trì một nguồn kiểu dữ liệu tại packages/contracts.
- Đọc tài liệu và file có liên quan đến Task ID. Thêm kiểm thử cho quy tắc nghiệp vụ thay đổi.
- Ghi Task ID, trạng thái, phạm vi, nhánh, commit, file, kết quả kiểm thử, vấn đề và nhiệm vụ kế tiếp trong docs/HANDOFF.md.
- Dữ liệu demo phải là dữ liệu hư cấu. Biến bí mật chỉ đặt trong môi trường backend. Giữ demo và production trên các môi trường riêng.
