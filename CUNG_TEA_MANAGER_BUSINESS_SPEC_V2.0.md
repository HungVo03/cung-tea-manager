# CƯNG TEA MANAGER

## MASTER BUSINESS SPECIFICATION — V2.0

**Trạng thái:** Tổng hợp toàn bộ nghiệp vụ đã thảo luận để kiểm tra và xác nhận trước khi xây dựng dự án.

**Định hướng:** Mobile-first · Tối giản thao tác · Tự động hóa · Chi phí thấp · Dễ dàng mở rộng.

---

# I. TỔNG QUAN DỰ ÁN

## 1. Mục tiêu

Xây dựng website quản lý vận hành dành cho chủ quán trà sữa nhỏ, giúp chủ quán và quản lý theo dõi hoạt động cửa hàng từ xa, đồng thời giúp nhân viên thực hiện công việc hằng ngày bằng điện thoại cá nhân.

| Mã  | Module              | Chức năng                              |
| --- | ------------------- | -------------------------------------- |
| M01 | Nhân viên           | Hồ sơ, tài khoản, trạng thái           |
| M02 | Phân quyền          | Chức vụ và quyền hạn                   |
| M03 | Ca làm              | Thiết lập, đăng ký và điều phối ca     |
| M04 | Chấm công           | Check-in, Check-out, giờ công          |
| M05 | Tiền lương          | Thiết lập lương, tính thu nhập         |
| M06 | Vệ sinh vận hành    | Checklist công việc chung theo ca      |
| M07 | Báo cáo nguyên liệu | Kiểm tra số lượng và chất lượng đầu ca |
| M08 | Thông báo           | Thông báo nội bộ và thông báo đẩy      |
| M09 | Tổng quan           | Giám sát và xử lý bất thường           |
| M10 | Báo cáo             | Tổng hợp dữ liệu vận hành              |
| M11 | Cài đặt             | Cấu hình hệ thống và cửa hàng          |
| M12 | Dữ liệu             | Google Sheets, sao lưu, xuất Excel     |

## 2. Nguyên tắc vận hành

- Nhân viên thao tác ít nhất.
- Quản lý chỉ cần can thiệp khi có bất thường.
- Thiết lập một lần, tự động sử dụng nhiều lần.
- Hạn chế nhập lại thông tin.
- Không bắt buộc cài ứng dụng riêng.
- Dữ liệu được cập nhật giữa các thiết bị.
- Có khả năng mở rộng thêm chức năng mà không phải xây dựng lại hệ thống.

## 3. Sơ đồ vận hành tổng thể

```mermaid
flowchart TD
 A[Quản lý thiết lập cửa hàng] --> B[Nhân viên và phân quyền]
 A --> C[Mẫu ca làm]
 A --> D[Mẫu checklist]
 A --> E[Danh mục nguyên liệu]
 A --> F[Đơn giá lương]
 C --> G[Tự động mở đăng ký ca]
 G --> H[Nhân viên đăng ký]
 H --> I[Tự động duyệt]
 I --> J[Check-in Wi-Fi và GPS]
 J --> K[Báo cáo nguyên liệu đầu ca]
 J --> L[Checklist vệ sinh vận hành]
 K --> M[Quản lý nhận báo cáo]
 L --> N[Check-out]
 N --> O[Tổng hợp giờ công]
 O --> P[Tính lương tự động]
 P --> Q[Nhân viên xem thu nhập]
 M --> R[Tổng quan quản lý]
 O --> R
 L --> R
```

# II. ĐỐI TƯỢNG SỬ DỤNG

## 4. Vai trò trong hệ thống

| Quyền hạn                   | Chủ quán |  Quản lý   | Nhân viên |
| --------------------------- | :------: | :--------: | :-------: |
| Quản lý toàn bộ hệ thống    |    ✓     | Theo quyền |     —     |
| Quản lý nhân viên           |    ✓     | Theo quyền |     —     |
| Thiết lập phân quyền        |    ✓     | Theo quyền |     —     |
| Thiết lập ca làm            |    ✓     |     ✓      |     —     |
| Đăng ký ca cá nhân          |    ✓     |     ✓      |     ✓     |
| Chấm công cá nhân           |    ✓     |     ✓      |     ✓     |
| Duyệt điều chỉnh chấm công  |    ✓     | Theo quyền |     —     |
| Thiết lập lương             |    ✓     | Theo quyền |     —     |
| Xem lương cá nhân           |    ✓     |     ✓      |     ✓     |
| Xem lương toàn bộ nhân viên |    ✓     | Theo quyền |     —     |
| Tạo checklist               |    ✓     |     ✓      |     —     |
| Thực hiện checklist         |    ✓     |     ✓      |     ✓     |
| Thiết lập nguyên liệu       |    ✓     |     ✓      |     —     |
| Gửi báo cáo nguyên liệu     |    ✓     |     ✓      |     ✓     |
| Nhận báo cáo nguyên liệu    |    ✓     |     ✓      |     —     |
| Quản lý dữ liệu và sao lưu  |    ✓     | Theo quyền |     —     |

Chủ quán có thể tạo thêm chức vụ và tùy chỉnh quyền hạn. Quản lý không được tự cấp quyền vượt quá quyền hạn của mình.

# III. TOÀN BỘ GIAO DIỆN

## 5. Giao diện nhân viên

Thanh điều hướng chính chỉ có **4 mục**:

```mermaid
graph TD
 A[Giao diện nhân viên] --> B[Hôm nay]
 A --> C[Ca làm]
 A --> D[Lịch sử]
 A --> E[Cá nhân]
 B --> B1[Check-in và Check-out]
 B --> B2[Vệ sinh vận hành]
 B --> B3[Báo cáo nguyên liệu]
 C --> C1[Đăng ký ca]
 C --> C2[Lịch của tôi]
 C --> C3[Thu nhập]
 D --> D1[Chấm công]
 D --> D2[Công việc]
 D --> D3[Báo cáo đã gửi]
 E --> E1[Hồ sơ]
 E --> E2[Thông báo và thiết bị]
 E --> E3[Bảo mật]
```

| Màn hình | Nội dung hiển thị                                                  |
| -------- | ------------------------------------------------------------------ |
| Hôm nay  | Ca hiện tại, nút chấm công, thời gian làm việc, hai loại checklist |
| Ca làm   | Đăng ký ca, lịch cá nhân, tổng giờ công và tiền lương              |
| Lịch sử  | Lịch sử chấm công, công việc và báo cáo                            |
| Cá nhân  | Hồ sơ, thiết bị, bảo mật, cài đặt                                  |

**Không có tab tiền lương riêng.** Tiền lương được tích hợp trong mục Ca làm.

## 6. Giao diện quản lý

Thanh điều hướng gồm **5 mục**:

```mermaid
graph TD
 A[Giao diện quản lý] --> B[Tổng quan]
 A --> C[Nhân viên]
 A --> D[Ca làm]
 A --> E[Công việc]
 A --> F[Thêm]
 B --> B1[Chỉ số vận hành]
 B --> B2[Trung tâm xử lý]
 C --> C1[Danh sách nhân viên]
 C --> C2[Hồ sơ và phân quyền]
 D --> D1[Lịch làm]
 D --> D2[Thiết lập ca]
 D --> D3[Chấm công]
 D --> D4[Tiền lương]
 E --> E1[Vệ sinh vận hành]
 E --> E2[Báo cáo nguyên liệu]
 E --> E3[Thiết lập mẫu]
 F --> F1[Báo cáo]
 F --> F2[Cài đặt]
 F --> F3[Dữ liệu và sao lưu]
 F --> F4[Tài khoản và bảo mật]
```

Thông báo nằm tại biểu tượng chuông phía trên màn hình của tất cả vai trò, không chiếm thêm mục điều hướng.

# IV. CHI TIẾT NGHIỆP VỤ TỪNG MODULE

## M01. Quản lý nhân viên

### Quản lý thực hiện

- [ ] Xem danh sách nhân viên.
- [ ] Tìm kiếm và lọc nhân viên.
- [ ] Thêm nhân viên.
- [ ] Chỉnh sửa hồ sơ.
- [ ] Tạo và mời tài khoản.
- [ ] Thiết lập chức vụ.
- [ ] Thiết lập mức lương.
- [ ] Xem lịch làm cá nhân.
- [ ] Xem lịch sử chấm công.
- [ ] Xem lịch sử công việc.
- [ ] Khóa hoặc mở khóa tài khoản.
- [ ] Quản lý nhân viên đã nghỉ việc.

### Thông tin nhân viên

| Trường thông tin   | Yêu cầu                           |
| ------------------ | --------------------------------- |
| Mã nhân viên       | Tự động tạo                       |
| Họ và tên          | Bắt buộc                          |
| Ảnh đại diện       | Tùy chọn                          |
| Số điện thoại      | Thông tin liên hệ                 |
| Email              | Phục vụ tài khoản                 |
| Chức vụ            | Có thể tùy chỉnh                  |
| Ngày bắt đầu làm   | Quản lý nhập                      |
| Mức lương theo giờ | Quản lý thiết lập                 |
| Trạng thái         | Đang hoạt động, tạm khóa, đã nghỉ |
| Ghi chú            | Tùy chọn                          |

Trạng thái đang làm việc hay ngoài ca được xác định tự động từ dữ liệu chấm công. Nhân viên nghỉ việc bị khóa quyền truy cập nhưng vẫn giữ toàn bộ lịch sử làm việc.

## M02. Quản lý phân quyền

Ba vai trò mặc định: Chủ quán, Quản lý và Nhân viên. Chủ quán có thể tạo vai trò mới như ca trưởng, thu ngân, pha chế hoặc phục vụ.

| Nhóm quyền  | Hành động                       |
| ----------- | ------------------------------- |
| Nhân viên   | Xem, thêm, sửa, khóa            |
| Ca làm      | Xem, tạo, sửa, điều phối        |
| Chấm công   | Xem, điều chỉnh, phê duyệt      |
| Tiền lương  | Xem, thiết lập, xác nhận        |
| Checklist   | Tạo, giao, thực hiện, kiểm tra  |
| Nguyên liệu | Thiết lập, báo cáo, xem báo cáo |
| Hệ thống    | Cấu hình, sao lưu, phân quyền   |

Giao diện thiết lập quyền sử dụng nút bật/tắt đơn giản. Mọi quyền phải được kiểm tra tại backend, không chỉ ẩn chức năng trên giao diện.

## M03. Quản lý ca làm

### 3.1. Quản lý thiết lập mẫu ca

| Ca làm   | Bắt đầu | Kết thúc | Số nhân viên |
| -------- | ------: | -------: | -----------: |
| Ca sáng  |   08:00 |    12:00 |            2 |
| Ca chiều |   12:00 |    17:00 |            3 |
| Ca tối   |   17:00 |    22:00 |            3 |

Dữ liệu trên là ví dụ, quản lý được tùy chỉnh toàn bộ.

Mỗi mẫu ca có tên, khung giờ, số lượng nhân viên cần thiết, ngày áp dụng trong tuần, lịch lặp tự động, thời gian mở và đóng đăng ký, điều kiện đăng ký, checklist vệ sinh tương ứng, quy định đổi hoặc hủy ca.

### 3.2. Nhân viên đăng ký ca

```mermaid
flowchart TD
 A[Quản lý thiết lập mẫu ca] --> B[Tự động tạo lịch tuần]
 B --> C[Thông báo mở đăng ký]
 C --> D[Nhân viên chọn nhiều ca]
 D --> E{Kiểm tra điều kiện}
 E -->|Hợp lệ| F[Tự động duyệt]
 E -->|Đã đủ người| G[Danh sách chờ]
 E -->|Trùng lịch| H[Thông báo không hợp lệ]
 G --> I{Có suất trống?}
 I -->|Có và đủ điều kiện| F
 F --> J[Lịch làm cá nhân]
 J --> K[Thông báo nhắc giờ làm]
```

### 3.3. Quy tắc vận hành

| Tình huống                  | Xử lý                              |
| --------------------------- | ---------------------------------- |
| Ca còn chỗ và đủ điều kiện  | Tự động duyệt                      |
| Ca đã đủ người              | Đưa vào danh sách chờ              |
| Trùng thời gian làm         | Không cho đăng ký                  |
| Nhân viên hủy ca            | Kiểm tra người trong danh sách chờ |
| Ca thiếu nhân viên          | Thông báo quản lý                  |
| Thay đổi ca                 | Thông báo người liên quan          |
| Hai người đăng ký suất cuối | Chỉ duyệt một người                |

Quản lý không cần duyệt từng đăng ký hợp lệ.

## M04. Chấm công

### 4.1. Phương thức đã thống nhất

**Wi-Fi của quán kết hợp GPS, bán kính mặc định 50 mét.**

```mermaid
flowchart TD
 A[Nhân viên đến quán] --> B[Kết nối Wi-Fi]
 B --> C[Nhấn Check-in]
 C --> D[Backend kiểm tra IP mạng]
 C --> E[Kiểm tra GPS]
 D --> F{Cả hai hợp lệ?}
 E --> F
 F -->|Có| G[Ghi nhận giờ máy chủ]
 F -->|Không| H[Thử lại hoặc yêu cầu duyệt]
 G --> I[Kích hoạt công việc trong ca]
 H --> J[Quản lý xử lý ngoại lệ]
```

### 4.2. Điều kiện Check-in

| Điều kiện        | Yêu cầu                              |
| ---------------- | ------------------------------------ |
| Tài khoản        | Đang hoạt động                       |
| Ca làm           | Có ca hợp lệ                         |
| Mạng             | IP phù hợp mạng cửa hàng đã cấu hình |
| GPS              | Trong bán kính cho phép              |
| Độ chính xác GPS | Đáp ứng ngưỡng xác minh              |
| Thời gian        | Sử dụng thời gian máy chủ            |
| Trùng dữ liệu    | Không có phiên chấm công trùng       |

### 4.3. Trong ca làm

Hiển thị thời gian đã Check-in, thời lượng làm việc, checklist vệ sinh và báo cáo nguyên liệu đầu ca.

### 4.4. Check-out

```mermaid
flowchart TD
 A[Nhấn Check-out] --> B[Xác minh Wi-Fi và GPS]
 B -->|Hợp lệ| C{Checklist hoàn thành?}
 B -->|Không hợp lệ| H[Yêu cầu điều chỉnh]
 C -->|Có| F[Ghi nhận kết thúc ca]
 C -->|Chưa| D{Còn nhân viên trong ca?}
 D -->|Có| F
 D -->|Không| E[Chọn lý do công việc tồn đọng]
 E --> F
 E --> G[Thông báo quản lý]
 F --> I[Tổng hợp giờ công]
 I --> J[Tính lương dự kiến]
```

Không bắt buộc hoàn thành toàn bộ checklist mới được Check-out. Nếu là nhân viên cuối cùng và còn công việc tồn đọng, yêu cầu ghi nhận lý do và thông báo quản lý. Không làm sai lệch giờ công thực tế vì công việc chưa hoàn thành.

### 4.5. Xử lý ngoại lệ

| Trường hợp          | Giải pháp                         |
| ------------------- | --------------------------------- |
| GPS sai lệch        | Cho phép thử lại hoặc gửi yêu cầu |
| IP quán thay đổi    | Quản lý xác minh và cập nhật      |
| Mất mạng            | Hiển thị chưa đồng bộ             |
| Quên Check-in       | Gửi yêu cầu điều chỉnh            |
| Quên Check-out      | Nhắc nhở và gửi yêu cầu           |
| Nhấn nhiều lần      | Không tạo bản ghi trùng           |
| Ca qua ngày         | Tính đúng thời gian thực tế       |
| Điều chỉnh giờ công | Lưu lý do và người phê duyệt      |

Website chỉ lấy vị trí khi chấm công, không theo dõi liên tục. Xác minh IP và GPS giúp hạn chế gian lận nhưng không bảo đảm tuyệt đối sự hiện diện tại quán.

## M05. Quản lý tiền lương

### 5.1. Quản lý thiết lập lương

- Thiết lập đơn giá theo giờ cho từng nhân viên và ngày hiệu lực.
- Điều chỉnh đơn giá, phụ cấp và thưởng.
- Kiểm tra tổng giờ công.
- Quản lý kỳ lương.
- Xác nhận và khóa kỳ lương.
- Ghi nhận thanh toán.
- Xuất bảng lương Excel.

### 5.2. Nhân viên xem thu nhập

Hiển thị trong **Ca làm → Thu nhập**.

| Nội dung                  | Giá trị minh họa |
| ------------------------- | ---------------: |
| Số ca đã làm              |            20 ca |
| Tổng giờ công             |          100 giờ |
| Mức lương                 |     25.000 đ/giờ |
| Lương cơ bản              |      2.500.000 đ |
| Phụ cấp                   |        200.000 đ |
| Thưởng                    |        100.000 đ |
| **Tổng thu nhập dự kiến** |  **2.800.000 đ** |

### 5.3. Công thức

- Lương cơ bản = Phút công được duyệt / 60 × Đơn giá giờ.
- Thu nhập = Lương cơ bản + Phụ cấp + Thưởng + Điều chỉnh hợp lệ.

### 5.4. Trạng thái kỳ lương

```mermaid
flowchart LR
 A[Đang tính dự kiến] --> B[Chờ xác nhận]
 B --> C[Đã xác nhận]
 C --> D[Đã thanh toán]
```

Thay đổi đơn giá phải áp dụng đúng thời điểm hiệu lực, không ghi đè lịch sử kỳ lương đã xác nhận. Nhân viên chỉ được xem lương của chính mình.

Các quy định cụ thể về tăng ca, ngày lễ, thời gian nghỉ và kỳ trả lương cần được xác nhận thêm trước khi sử dụng bảng lương chính thức.

## M06. Checklist vệ sinh và vận hành

### 6.1. Quản lý tạo mẫu checklist

| Thông tin           | Nội dung               |
| ------------------- | ---------------------- |
| Tên checklist       | Ví dụ: Vệ sinh ca sáng |
| Ca áp dụng          | Ca sáng, chiều, tối    |
| Danh sách công việc | Tùy chỉnh              |
| Thứ tự              | Có thể sắp xếp         |
| Thời hạn            | Theo từng công việc    |
| Lịch lặp            | Tự động theo ca        |
| Ảnh minh chứng      | Tùy chọn               |
| Yêu cầu kiểm duyệt  | Tùy chọn               |

### 6.2. Mẫu công việc thực tế

| Đầu ca               | Trong ca              | Cuối ca           |
| -------------------- | --------------------- | ----------------- |
| Vệ sinh quầy         | Lau bàn ghế           | Vệ sinh máy móc   |
| Kiểm tra thiết bị    | Vệ sinh khu vực khách | Rửa dụng cụ       |
| Chuẩn bị dụng cụ     | Bổ sung vật dụng      | Lau sàn           |
| Chuẩn bị khu vực bán | Kiểm tra vệ sinh      | Đổ rác            |
| Kiểm tra điện nước   | Báo cáo sự cố         | Kiểm tra đóng cửa |

### 6.3. Checklist chung theo ca

**Tất cả nhân viên trong cùng một ca sử dụng chung một checklist.**

```mermaid
flowchart TD
 A[Checklist chung ca sáng] --> B[Nhân viên A]
 A --> C[Nhân viên B]
 A --> D[Nhân viên C]
 B --> E[Hoàn thành vệ sinh quầy]
 C --> F[Hoàn thành vệ sinh máy]
 D --> G[Hoàn thành lau sàn]
 E --> H[Đồng bộ tiến độ chung]
 F --> H
 G --> H
 H --> I[Quản lý theo dõi]
```

Khi một nhân viên hoàn thành, những người khác trong ca đều nhìn thấy trạng thái đã hoàn thành. Lưu người thực hiện, thời gian, ghi chú và minh chứng nếu có.

### 6.4. Trạng thái công việc

| Trạng thái      | Ý nghĩa                           |
| --------------- | --------------------------------- |
| Chưa thực hiện  | Công việc chưa hoàn thành         |
| Đã hoàn thành   | Nhân viên đã xác nhận             |
| Chờ kiểm tra    | Áp dụng với việc cần duyệt        |
| Yêu cầu làm lại | Quản lý yêu cầu thực hiện lại     |
| Quá hạn         | Chưa hoàn thành đúng thời hạn     |
| Tồn đọng        | Ca kết thúc nhưng chưa hoàn thành |

Công việc thông thường chỉ cần một chạm để hoàn thành.

## M07. Checklist báo cáo nguyên liệu và sản phẩm

Module độc lập với checklist vệ sinh. Nhân viên kiểm tra nguyên liệu và sản phẩm còn lại khi bắt đầu ca, sau đó gửi báo cáo trực tiếp cho quản lý. Không xây dựng hệ thống quản lý xuất nhập kho chuyên sâu ở phiên bản này.

### 7.1. Quản lý thiết lập danh mục

| Trường             | Ví dụ        |
| ------------------ | ------------ |
| Tên nguyên liệu    | Trân châu    |
| Nhóm               | Topping      |
| Đơn vị tính        | Kg           |
| Ngưỡng tối thiểu   | 1            |
| Trạng thái sử dụng | Đang áp dụng |
| Thứ tự kiểm tra    | 01           |

Danh mục có thể bao gồm nguyên liệu, sản phẩm đã chuẩn bị, topping, bao bì và vật dụng phục vụ bán hàng.

### 7.2. Nhân viên kiểm tra đầu ca

| Nguyên liệu    | Đơn vị | Số lượng thực tế | Trạng thái              |
| -------------- | ------ | ---------------: | ----------------------- |
| Trà đã pha     | Lít    |                3 | 🟢 Đủ                   |
| Trân châu      | Kg     |              0,5 | 🟡 Sắp hết              |
| Sữa tươi       | Lít    |                4 | 🟢 Đủ                   |
| Ly 500 ml      | Cái    |                0 | 🔴 Hết                  |
| Thạch trái cây | Kg     |                1 | 🟠 Chất lượng có vấn đề |

Nhân viên nhập số lượng thực tế, đánh giá chất lượng và ghi chú nếu cần. Trạng thái đủ, sắp hết hoặc hết được tự động xác định dựa trên ngưỡng quản lý thiết lập. Chất lượng được đánh giá riêng.

### 7.3. Quy trình báo cáo

```mermaid
flowchart TD
 A[Check-in thành công] --> B[Hiển thị báo cáo đầu ca]
 B --> C[Kiểm tra nguyên liệu thực tế]
 C --> D[Nhập số lượng và chất lượng]
 D --> E[Gửi báo cáo]
 E --> F[Lưu dữ liệu]
 F --> G[Thông báo quản lý]
 F --> H{Có bất thường?}
 H -->|Có| I[Hiển thị cảnh báo]
 H -->|Không| J[Lưu lịch sử]
```

### 7.4. Màn hình quản lý nhận báo cáo

| Thông tin            | Nội dung                             |
| -------------------- | ------------------------------------ |
| Ca làm               | Ca sáng, chiều hoặc tối              |
| Người báo cáo        | Nhân viên thực hiện                  |
| Thời gian            | Thời điểm gửi                        |
| Đủ nguyên liệu       | Tổng số mục                          |
| Sắp hết              | Tổng số mục                          |
| Đã hết               | Tổng số mục                          |
| Chất lượng có vấn đề | Tổng số mục                          |
| Chi tiết             | Số lượng và ghi chú từng nguyên liệu |

Lọc theo ngày, ca làm, nhóm nguyên liệu và trạng thái.

### 7.5. Phạm vi đã chốt

- Kiểm tra nguyên liệu đầu ca.
- Một báo cáo chung cho mỗi ca.
- Quản lý là người nhận báo cáo.
- Không yêu cầu ca sau xác nhận bàn giao.
- Không quản lý nhập kho, xuất kho hoặc định mức tiêu hao ở V1.
- Không tự động trừ nguyên liệu theo đơn hàng.

## M08. Thông báo và duy trì đăng nhập

### 8.1. Duy trì đăng nhập

Tất cả vai trò chỉ cần đăng nhập lần đầu trên thiết bị cá nhân. Hệ thống tự duy trì và khôi phục phiên còn hiệu lực ở những lần truy cập sau. Quản lý nhiều thiết bị, đăng xuất từ xa và thu hồi phiên khi nhân viên nghỉ việc. Không lưu mật khẩu trực tiếp trong Google Sheets.

### 8.2. Danh sách thông báo

| Nội dung                      | Nhân viên | Quản lý |
| ----------------------------- | :-------: | :-----: |
| Mở đăng ký ca                 |     ✓     |    —    |
| Đăng ký thành công            |     ✓     |    —    |
| Thay đổi ca làm               |     ✓     |    ✓    |
| Được bổ sung từ danh sách chờ |     ✓     |    —    |
| Nhắc giờ vào ca               |     ✓     |    —    |
| Ca thiếu nhân viên            |     —     |    ✓    |
| Nhắc Check-in                 |     ✓     |    —    |
| Nhắc Check-out                |     ✓     |    ✓    |
| Chấm công bất thường          |     ✓     |    ✓    |
| Checklist chưa hoàn thành     |     ✓     |    ✓    |
| Công việc quá hạn             |     ✓     |    ✓    |
| Báo cáo nguyên liệu mới       |     —     |    ✓    |
| Thiếu nguyên liệu             |     —     |    ✓    |
| Chất lượng có vấn đề          |     —     |    ✓    |
| Điều chỉnh chấm công          |     ✓     |    ✓    |
| Cập nhật lương                |     ✓     |    —    |
| Kỳ lương cần xác nhận         |     —     |    ✓    |
| Thông báo nội bộ              |     ✓     |    ✓    |

### 8.3. Cách hoạt động

```mermaid
flowchart TD
 A[Đăng nhập lần đầu] --> B[Lưu phiên an toàn]
 B --> C[Hướng dẫn bật thông báo]
 C --> D[Đăng ký thiết bị]
 D --> E[Sử dụng hệ thống]
 E --> F[Đóng website]
 F --> G[Nhận thông báo đẩy]
 G --> H[Chạm thông báo]
 H --> I[Khôi phục phiên]
 I --> J[Mở đúng màn hình liên quan]
```

Thông báo đồng bộ giữa các thiết bị của cùng tài khoản. Thiết bị cần tương thích và được người dùng cấp quyền. Hệ thống không thể tự ép trình duyệt hoặc hệ điều hành bật quyền này. Không hiển thị dữ liệu lương nhạy cảm trên màn hình khóa.

## M09. Dashboard quản lý

Dashboard là trung tâm điều hành toàn bộ cửa hàng.

| Chỉ số hôm nay        | Giá trị minh họa |
| --------------------- | ---------------: |
| Nhân viên đang làm    |              4/6 |
| Nhân viên đi muộn     |                1 |
| Ca thiếu người        |                1 |
| Tổng giờ công         |           28 giờ |
| Chi phí lương dự kiến |        700.000 đ |
| Công việc hoàn thành  |            18/24 |
| Báo cáo nguyên liệu   |           2/3 ca |

Tiến độ vệ sinh minh họa: ███████████████░░░░░ 75%.

| Tình trạng nguyên liệu  | Số lượng minh họa |
| ----------------------- | ----------------: |
| 🟢 Đủ                   |                15 |
| 🟡 Sắp hết              |                 3 |
| 🔴 Hết                  |                 1 |
| 🟠 Chất lượng có vấn đề |                 1 |

```mermaid
graph TD
 A[Trung tâm xử lý] --> B[Ca thiếu người]
 A --> C[Chấm công bất thường]
 A --> D[Công việc quá hạn]
 A --> E[Nguyên liệu thiếu]
 A --> F[Báo cáo đầu ca chưa gửi]
 A --> G[Yêu cầu điều chỉnh]
 A --> H[Kỳ lương cần xác nhận]
```

Quản lý chạm trực tiếp vào vấn đề cần xử lý để mở màn hình tương ứng. Không hiển thị doanh thu bán hàng vì phiên bản này chưa có POS. Chỉ số thực tế phải tính từ dữ liệu, không hardcode KPI minh họa.

## M10. Báo cáo và phân tích

| Nhóm báo cáo | Nội dung                             |
| ------------ | ------------------------------------ |
| Nhân viên    | Số lượng, trạng thái, lịch sử        |
| Ca làm       | Số ca, tỷ lệ đủ người, ca thiếu      |
| Chấm công    | Giờ công, đi muộn, về sớm            |
| Tiền lương   | Chi phí lương, thu nhập nhân viên    |
| Vệ sinh      | Tỷ lệ hoàn thành, công việc quá hạn  |
| Nguyên liệu  | Số lượng báo cáo, lịch sử tình trạng |

Lọc theo ngày, tuần, tháng, khoảng thời gian, nhân viên và ca làm. Hỗ trợ xuất báo cáo Excel.

## M11. Cài đặt hệ thống

| Nhóm cài đặt | Nội dung                              |
| ------------ | ------------------------------------- |
| Cửa hàng     | Tên, logo, địa chỉ, thông tin liên hệ |
| Wi-Fi        | Cấu hình IP mạng cửa hàng             |
| GPS          | Tọa độ, bán kính, độ chính xác        |
| Ca làm       | Quy tắc đăng ký, hủy ca, thời gian    |
| Chấm công    | Quy tắc đi muộn, giờ công, điều chỉnh |
| Tiền lương   | Chu kỳ và cách tính                   |
| Checklist    | Quy tắc nhắc việc                     |
| Nguyên liệu  | Thời điểm yêu cầu báo cáo             |
| Thông báo    | Loại thông báo và thời gian nhắc      |
| Phân quyền   | Quyền của từng vai trò                |
| Dữ liệu      | Kết nối Google Sheets và sao lưu      |
| Bảo mật      | Thiết bị, phiên đăng nhập             |

Các quy tắc nghiệp vụ cần cấu hình được thay vì viết cố định trong mã nguồn.

## M12. Dữ liệu và sao lưu

Chi tiết tại phần VII: Google Sheets là nguồn dữ liệu nghiệp vụ chính, Google Drive lưu trữ file, hỗ trợ sao lưu và xuất Excel. Nhân viên không truy cập trực tiếp file dữ liệu; backend kiểm tra quyền, chống ghi trùng và xử lý xung đột.

# V. TỰ ĐỘNG HÓA HỆ THỐNG

## 19. Danh sách tác vụ tự động

| Tác vụ                   | Điều kiện thực hiện                 |
| ------------------------ | ----------------------------------- |
| Tạo lịch làm             | Hằng tuần                           |
| Mở đăng ký               | Theo lịch cấu hình                  |
| Duyệt đăng ký            | Khi đủ điều kiện                    |
| Điều phối danh sách chờ  | Khi có suất trống                   |
| Nhắc vào ca              | Trước giờ làm                       |
| Tạo checklist            | Theo ca làm                         |
| Nhắc báo cáo nguyên liệu | Khi chưa gửi đầu ca                 |
| Cảnh báo nguyên liệu     | Khi dưới ngưỡng hoặc lỗi chất lượng |
| Đồng bộ checklist        | Khi có thay đổi                     |
| Nhắc Check-out           | Khi kết thúc ca                     |
| Tổng hợp giờ công        | Khi cập nhật chấm công              |
| Tính lương               | Khi giờ công được cập nhật          |
| Tổng hợp báo cáo         | Theo ngày, tuần, tháng              |
| Sao lưu                  | Theo lịch cấu hình                  |

Hệ thống tự động xử lý trường hợp bình thường, quản lý chỉ xử lý ngoại lệ.

# VI. THIẾT KẾ TRẢI NGHIỆM NGƯỜI DÙNG

## 20. Phong cách giao diện

Modern Tea Boutique × Minimal Management.

| Thành phần | Thiết kế                   |
| ---------- | -------------------------- |
| Màu chính  | `#24513F` — Xanh trà       |
| Màu nền    | `#F8F6F0` — Kem            |
| Màu phụ    | `#B8C7B1` — Sage           |
| Màu nhấn   | `#C98E4D` — Hổ phách       |
| Màu chữ    | `#24352D`                  |
| Font       | Be Vietnam Pro hoặc Inter  |
| Mobile     | Thanh điều hướng phía dưới |
| Desktop    | Sidebar                    |
| Ngôn ngữ   | 100% tiếng Việt            |

Giao diện hiện đại, rõ ràng, ít chữ, hạn chế hiệu ứng dư thừa và không mang phong cách template AI đại trà.

## 21. Mục tiêu tối ưu thao tác

| Hoạt động              |                               Số thao tác mục tiêu |
| ---------------------- | -------------------------------------------------: |
| Truy cập lại website   |                            Không cần đăng nhập lại |
| Check-in thông thường  |                                             1 chạm |
| Check-out thông thường |                                             1 chạm |
| Hoàn thành checklist   |                                             1 chạm |
| Xem tiền lương         | 1 chạm từ điều hướng (hiển thị nhanh trong Ca làm) |
| Xem cảnh báo quản lý   |                                             1 chạm |
| Đăng ký nhiều ca       |                          Chọn nhiều và gửi một lần |
| Duyệt ca hợp lệ        |                                            Tự động |
| Giao checklist định kỳ |                                            Tự động |
| Tính lương dự kiến     |                                            Tự động |

Mục tiêu một chạm áp dụng khi thiết bị đã đăng nhập, cấp quyền cần thiết và đáp ứng điều kiện xác minh.

# VII. DỮ LIỆU VÀ KIẾN TRÚC KỸ THUẬT

## 22. Phương án lưu trữ đã thống nhất

Sử dụng **Google Sheets trên Google Drive** làm nguồn lưu trữ dữ liệu nghiệp vụ chính. Không sử dụng PostgreSQL trong phiên bản đầu tiên.

```mermaid
flowchart TD
 A[Nhân viên và quản lý] --> B[Website PWA]
 B --> C[Cloudflare Workers]
 C --> D[Xử lý nghiệp vụ]
 D --> E[Điều phối chống xung đột]
 E <--> F[Google Sheets]
 F --- G[Google Drive]
 C <--> H[Firebase Authentication]
 C --> I[Firebase Cloud Messaging]
 I --> A
 G --> J[Sao lưu và xuất Excel]
```

## 23. Danh sách 23 bảng dữ liệu

| STT | Sheet              | Mục đích              |
| --: | ------------------ | --------------------- |
|  01 | Employees          | Nhân viên             |
|  02 | Roles              | Chức vụ               |
|  03 | Permissions        | Phân quyền            |
|  04 | Devices            | Thiết bị và thông báo |
|  05 | ShiftTemplates     | Mẫu ca                |
|  06 | Shifts             | Ca làm thực tế        |
|  07 | ShiftRegistrations | Đăng ký ca            |
|  08 | Attendance         | Chấm công             |
|  09 | AttendanceRequests | Điều chỉnh chấm công  |
|  10 | SalaryRates        | Đơn giá lương         |
|  11 | PayrollPeriods     | Kỳ lương              |
|  12 | PayrollDetails     | Chi tiết tiền lương   |
|  13 | ChecklistTemplates | Mẫu checklist         |
|  14 | ChecklistItems     | Danh mục công việc    |
|  15 | ChecklistResults   | Kết quả thực hiện     |
|  16 | Ingredients        | Danh mục nguyên liệu  |
|  17 | StockReports       | Báo cáo nguyên liệu   |
|  18 | StockReportDetails | Chi tiết báo cáo      |
|  19 | Notifications      | Thông báo             |
|  20 | Settings           | Cấu hình              |
|  21 | AuditLogs          | Nhật ký hoạt động     |
|  22 | Operations         | Chống xử lý trùng     |
|  23 | ScheduledJobs      | Tác vụ tự động        |

Đây là cấu trúc đề xuất. Có thể bổ sung bảng hoặc trường nếu nghiệp vụ yêu cầu, không tạo dữ liệu dư thừa.

## 24. Công nghệ

| Thành phần       | Công nghệ                 |
| ---------------- | ------------------------- |
| Frontend         | React + Vite + TypeScript |
| Backend          | Hono + TypeScript         |
| UI               | Tailwind CSS + shadcn/ui  |
| Hosting          | Cloudflare Workers        |
| Dữ liệu          | Google Sheets API         |
| Lưu trữ file     | Google Drive              |
| Chống xung đột   | Durable Objects           |
| Đăng nhập        | Firebase Authentication   |
| Thông báo        | Firebase Cloud Messaging  |
| Tự động hóa      | Cloudflare Cron           |
| Kiểm thử         | Vitest + Playwright       |
| Quản lý mã nguồn | GitHub                    |

**Chi phí hạ tầng mục tiêu: 0 đồng/tháng**, với điều kiện không vượt hạn mức miễn phí và không sử dụng dịch vụ trả phí bổ sung. Chưa kiểm chứng mức sử dụng thực tế.

# VIII. PHƯƠNG ÁN PHÁT TRIỂN

## 25. Hai chế độ hoạt động

| Nội dung   | Demo                      | Production         |
| ---------- | ------------------------- | ------------------ |
| Mục đích   | Dùng thử và phát triển    | Vận hành thực tế   |
| Dữ liệu    | Dữ liệu mẫu               | Google Sheets thật |
| Đăng nhập  | Tài khoản thử nghiệm      | Firebase           |
| Thông báo  | Nội bộ                    | Nội bộ và Push     |
| Chấm công  | Mô phỏng xác minh         | Wi-Fi và GPS thật  |
| Người dùng | Kiểm thử                  | Nhân viên thực tế  |
| Chi phí    | Không cần dịch vụ trả phí | Hướng đến 0 đ      |

Hai chế độ sử dụng chung giao diện, hợp đồng API và logic nghiệp vụ. Không sử dụng cơ chế đăng nhập giả lập hoặc âm thầm chuyển sang dữ liệu giả trong Production.

## 26. Phối hợp các AI phát triển

```mermaid
flowchart TD
 A[Master Business Specification] --> B[Codex Cloud]
 B --> C[Website Demo]
 C --> D[GitHub]
 D --> E[Codex Local]
 D --> F[Google Antigravity]
 E --> G[Nghiệp vụ và tích hợp]
 F --> H[Hoàn thiện UI UX]
 G --> I[Kiểm thử tích hợp]
 H --> I
 I --> J[Kết nối dữ liệu thật]
 J --> K[Triển khai chính thức]
```

Sử dụng một repository chung, nhánh riêng cho từng nhiệm vụ, hợp đồng API thống nhất và kiểm thử trước khi hợp nhất mã nguồn.

# IX. ĐỊNH HƯỚNG MỞ RỘNG

## 27. Những chức năng chưa thực hiện trong V1

```mermaid
graph TD
 A[Cưng Tea Manager] --> B[V1 - Nhân sự và vận hành]
 A -.-> C[Quản lý kho chuyên sâu]
 A -.-> D[Bán hàng POS]
 A -.-> E[Thu chi]
 A -.-> F[Quản lý khách hàng CRM]
 A -.-> G[Quản lý nhà cung cấp]
 A -.-> H[Nhiều chi nhánh]
 A -.-> I[Trợ lý AI]
```

Kiến trúc cần sẵn sàng mở rộng, nhưng không xây dựng trước những module chưa cần thiết.

# X. KIỂM TRA VÀ XÁC NHẬN NGHIỆP VỤ

## 28. Những nội dung đã thống nhất

| Nội dung                                    | Quyết định |
| ------------------------------------------- | ---------- |
| Ưu tiên mobile                              | ✓          |
| Nhân viên sử dụng điện thoại cá nhân        | ✓          |
| Nhân viên có 4 tab                          | ✓          |
| Quản lý có 5 tab                            | ✓          |
| Lương nằm trong mục Ca làm                  | ✓          |
| Quản lý thiết lập mẫu ca                    | ✓          |
| Nhân viên tự đăng ký ca                     | ✓          |
| Tự động duyệt ca đủ điều kiện               | ✓          |
| Chấm công bằng Wi-Fi và GPS                 | ✓          |
| GPS mặc định 50 mét                         | ✓          |
| Checklist chung theo ca                     | ✓          |
| Cho Check-out khi chưa hoàn thành checklist | ✓          |
| Tách riêng hai loại checklist               | ✓          |
| Báo cáo nguyên liệu đầu ca                  | ✓          |
| Quản lý nhận báo cáo nguyên liệu            | ✓          |
| Duy trì đăng nhập                           | ✓          |
| Thông báo cho tất cả vai trò                | ✓          |
| Lưu dữ liệu Google Sheets                   | ✓          |
| Hosting Cloudflare                          | ✓          |
| Phát triển bằng nhiều AI                    | ✓          |

## 29. Những nội dung cần xác nhận thêm

Các nội dung sau là phương án mặc định đề xuất, chưa phải quyết định cuối cùng.

| STT | Nội dung                                | Phương án đề xuất                           |
| --: | --------------------------------------- | ------------------------------------------- |
|   1 | Chu kỳ trả lương                        | Hằng tháng                                  |
|   2 | Cách tính giờ công                      | Theo thời gian thực tế được duyệt           |
|   3 | Quy định đi muộn                        | Cho phép quản lý cấu hình                   |
|   4 | Thời gian đăng ký ca                    | Đăng ký theo tuần                           |
|   5 | Thứ tự duyệt danh sách chờ              | Ưu tiên người đăng ký trước và đủ điều kiện |
|   6 | Hủy ca sát giờ                          | Yêu cầu quản lý duyệt                       |
|   7 | Nhắc báo cáo nguyên liệu                | Sau 15 phút vào ca nếu chưa gửi             |
|   8 | Nhắc vào ca                             | Trước 30 phút                               |
|   9 | Ảnh minh chứng checklist                | Chỉ áp dụng khi quản lý yêu cầu             |
|  10 | Báo cáo nguyên liệu đã gửi              | Cho phép điều chỉnh có lưu lịch sử          |
|  11 | Nhân viên làm ngoài ca đăng ký          | Quản lý xét duyệt ngoại lệ                  |
|  12 | Sao lưu dữ liệu                         | Hằng ngày                                   |
|  13 | Thưởng và phụ cấp                       | Quản lý thiết lập thủ công                  |
|  14 | Phương thức đăng nhập                   | Email và mật khẩu                           |
|  15 | Quy định nghỉ giữa ca, tăng ca, ngày lễ | Cấu hình sau khi xác nhận nghiệp vụ         |

---

**Đánh giá tổng thể:** Bản nghiệp vụ bao quát 12 module của Cưng Tea Manager, từ quản lý nhân viên đến tự động hóa vận hành.

Đề xuất sử dụng tài liệu này làm nguồn yêu cầu nghiệp vụ chính thức duy nhất cho Codex Cloud, Codex Local và Antigravity sau khi chủ dự án kiểm tra và xác nhận. Những nội dung tại mục 29 vẫn là đề xuất, chưa phải quyết định cuối cùng.

**Trạng thái:** Đây là đặc tả dự án, chưa xác nhận các chức năng đã được lập trình, kiểm thử hoặc triển khai thực tế.
