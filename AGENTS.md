# Quy tắc làm việc với Cưng Tea Manager

- Gắn một Task ID và một AI phụ trách chính cho mỗi nhiệm vụ. Xác định phạm vi file trước khi sửa.
- Dùng nhánh và worktree riêng khi có repository dùng chung. Không push trực tiếp vào main. Giữ thay đổi ngoài phạm vi của tác vụ cho người đang phụ trách.
- GitHub Issues là nguồn trạng thái chính khi nhóm kết nối GitHub. Dùng docs/TASKS.md làm backlog khởi tạo hoặc khi làm ngoại tuyến.
- Thống nhất thay đổi hợp đồng API trước khi nhiều AI tiếp tục phát triển. Duy trì một nguồn kiểu dữ liệu tại packages/contracts.
- Đọc tài liệu và file có liên quan đến Task ID. Thêm kiểm thử cho quy tắc nghiệp vụ thay đổi.
- Ghi Task ID, trạng thái, phạm vi, nhánh, commit, file, kết quả kiểm thử, vấn đề và nhiệm vụ kế tiếp trong docs/HANDOFF.md.
- Dữ liệu demo phải là dữ liệu hư cấu. Biến bí mật chỉ đặt trong môi trường backend. Giữ demo và production trên các môi trường riêng.
