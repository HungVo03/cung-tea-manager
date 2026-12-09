---

name: Cung Tea Manager Design System
version: 2.0.0
scope: apps/web
stack:

- React 19
- Tailwind CSS v4
- Lucide React
- Recharts
- Be Vietnam Pro
- Lucian UX/UI Prompt (#014, #072, #074, #403, #408, #416, #433, #435, #439, #462, #470)
  theme: light

---

# Cưng Tea Manager — Hệ thống Thiết kế (DESIGN.md)

## 1. Design Brief & Visual Direction

### Design Brief (chuẩn hóa)

- **Sản phẩm:** Cưng Tea Manager — ứng dụng web vận hành quán trà sữa (Mobile-first cho Nhân viên & Quản lý tại quán; Desktop Dashboard cho Chủ quán giám sát từ xa).
- **Đối tượng & Tác vụ chính:**
  - **Nhân viên (4 mục điều hướng):** `Hôm nay` (chấm công, đồng hồ ca, checklist vệ sinh, kiểm kê nguyên liệu), `Ca làm` (đăng ký ca, lịch cá nhân, thu nhập), `Lịch sử` (chấm công, công việc, báo cáo), `Cá nhân` (hồ sơ, thông báo đẩy, bảo mật).
  - **Chủ quán / Quản lý (5 mục điều hướng):** `Tổng quan` (chỉ số vận hành trực tiếp, trung tâm xử lý bất thường, biểu đồ giờ công), `Nhân viên` (danh sách, hồ sơ, phân quyền), `Ca làm` (lịch làm, mẫu ca, yêu cầu, chấm công, tiền lương), `Công việc` (checklist vệ sinh, báo cáo nguyên liệu, thiết lập mẫu), `Thêm` (báo cáo tổng hợp, cài đặt cửa hàng, dữ liệu & sao lưu, tài khoản).
  - **Thông báo:** Biểu tượng chuông ở thanh trên cùng (`#074`) dùng chung cho mọi vai trò.
- **Ràng buộc:** Giữ nguyên hợp đồng dữ liệu `packages/contracts`, luồng nghiệp vụ `CUNG_TEA_MANAGER_BUSINESS_SPEC_V2.0.md`, bảo toàn toàn bộ `.uNNN` CSS và comment bản quyền MIT của Lucian UX/UI Prompt.

### 5-Line Direction (`unslop`)

- **Product:** Ứng dụng vận hành quán trà sữa Cưng Tea cho nhân viên chấm công, làm checklist, kiểm kê trên điện thoại và chủ quán giám sát ca, lương, bất thường từ xa.
- **Character:** Rõ ràng, điềm tĩnh, thao tác nhanh.
- **World:** Giấy kraft ấm, lá trà xanh sẫm và sổ vận hành quầy pha chế gọn gàng.
- **Moments:** Thẻ chấm công & vòng tiến độ ca hiện tại trên `Hôm nay`; hero vận hành + biểu đồ giờ công tương tác trên `Tổng quan` & `Báo cáo`.
- **Signature:** Chấm trạng thái sống xanh trà cho ca đang chạy kết hợp hệ thẻ giấy ấm nhất quán trên mọi màn hình.

---

## 2. Design Tokens

```yaml
color:
  surface:
    bg: "#f5f1e8"             # Nền giấy kraft ấm toàn trang
    surface: "#fdfcf9"        # Bề mặt thẻ / panel / topbar / bottom-nav
    surfaceRaised: "#ede8dc"  # Bề mặt nâng nhẹ (thead, hover row, khung phụ)
    surfaceSubtle: "#e2dcd0"  # Đường ray thanh tiến độ, lưới biểu đồ
    heroSurface: "#163d2d"    # Bề mặt thẻ hero Tổng quan & điểm nhấn tối
  border:
    default: "rgba(24, 44, 34, 0.10)"
    strong: "rgba(24, 44, 34, 0.18)"
    onDark: "rgba(255, 255, 255, 0.16)"
  text:
    primary: "#182720"        # Tiêu đề, nội dung chính (tương phản > 12:1 trên bg)
    secondary: "#43534b"      # Nhãn phụ, mô tả (tương phản > 7:1 trên bg)
    muted: "#55645b"          # Metadata, chú thích nhỏ (đạt >= 4.5:1 trên bg & surface)
    onAccent: "#ffffff"       # Chữ trên nền xanh trà
    onDarkMuted: "#d9ede4"    # Chữ phụ trên nền hero xanh sẫm
  brand:
    green: "#1d4d3a"          # Màu nhấn chính duy nhất (Primary CTA, active nav)
    greenHover: "#153c2d"     # Trạng thái hover của Primary CTA
    greenSoft: "#e4efe9"      # Nền nhẹ cho active nav, badge trung tính, highlight
    dark: "#132c22"           # Xanh trà đậm cho brand wordmark & breadcrumb
  semantic:
    good: "#1b734d"
    goodSoft: "#e3f2ea"
    goodBorder: "rgba(27, 115, 77, 0.24)"
    warn: "#9f5a12"
    warnSoft: "#faeedc"
    warnInk: "#7a4610"
    warnBorder: "rgba(159, 90, 18, 0.24)"
    bad: "#b0362d"
    badSoft: "#fbeae5"
    badInk: "#8c2b23"
    badDeep: "#7f2424"        # Trạng thái hư hỏng nặng (thay màu tím cũ)
    badBorder: "rgba(176, 54, 45, 0.24)"

typography:
  family: '"Be Vietnam Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  numericVariant: "tabular-nums"
  weights:
    regular: 400
    medium: 500
    semibold: 600
  scale:
    xs: { size: "12px", lineHeight: "1.4" }    # Metadata, badge, label nhỏ (không dưới 12px)
    sm: { size: "13px", lineHeight: "1.45" }   # Secondary text, table cell, button md
    base: { size: "14px", lineHeight: "1.5" }  # Body mặc định, nav item
    md: { size: "15px", lineHeight: "1.45" }   # Card title mobile, button lg
    lg: { size: "16px", lineHeight: "1.4" }    # Input (tránh auto-zoom iOS), brand mobile
    xl: { size: "18px", lineHeight: "1.35" }   # Section title
    "2xl": { size: "24px", lineHeight: "1.2" } # Page title mobile
    "3xl": { size: "28px", lineHeight: "1.15" }# Page title tablet/desktop
    "4xl": { size: "32px", lineHeight: "1.15" }# Page title wide desktop

spacing:
  grid: "4px"
  scale:
    1: "4px"
    2: "8px"
    3: "12px"
    4: "16px"
    5: "20px"
    6: "24px"
    8: "32px"
    10: "40px"
    12: "48px"
  touchTargetMin: "44px"

radius:
  xs: "6px"      # Badge nhỏ, tag
  sm: "8px"      # Nút nhỏ (.btn-sm), item lồng trong card
  md: "12px"     # Control mặc định (button, input, nav item, bảng)
  lg: "16px"     # Panel, card chính, modal desktop
  xl: "20px"     # Khung đăng nhập, bottom sheet mobile
  pill: "999px"  # Chip lọc, thanh tiến độ, badge đếm

elevation:
  xs: "0 1px 2px rgba(24, 56, 44, 0.04)"
  sm: "0 2px 6px -1px rgba(24, 56, 44, 0.06), 0 1px 2px rgba(24, 56, 44, 0.04)"
  md: "0 10px 26px -10px rgba(24, 56, 44, 0.12)"
  lg: "0 20px 48px -18px rgba(24, 56, 44, 0.16)"

motion:
  ease: "cubic-bezier(0.22, 1, 0.36, 1)"
  easeOutSoft: "cubic-bezier(0.16, 1, 0.3, 1)"
  durations:
    fast: "150ms"
    medium: "220ms"
    enter: "320ms"
    staggerStep: "45ms"
  reducedMotion: "animation-duration: 0.001ms !important; transition-duration: 0.001ms !important"

breakpoints:
  xs: "480px"
  sheet: "640px"
  tableCard: "768px"
  desktopShell: "850px"
  loginSplit: "900px"
  checklistGrid: "1024px"
  wideDesktop: "1150px"
  maxContainer: "1440px"
```

---

## 3. Ánh xạ Lucian UX/UI Tokens (`lucian-tokens.css`)

| Lucian Token       | Giá trị ánh xạ trong Cưng Tea Manager | Ghi chú               |
| ------------------ | ------------------------------------- | --------------------- |
| `--ux-page`        | `var(--bg)`                           | Nền trang giấy ấm     |
| `--ux-surface`     | `var(--surface)`                      | Nền card / popover    |
| `--ux-surface-2`   | `var(--surface-raised)`               | Nền nâng nhẹ          |
| `--ux-surface-3`   | `var(--surface-subtle)`               | Nền track / skeleton  |
| `--ux-ink`         | `var(--text)`                         | Chữ chính             |
| `--ux-ink-2`       | `var(--text-secondary)`               | Chữ phụ               |
| `--ux-ink-3`       | `var(--text-muted)`                   | Chữ mờ đạt AA         |
| `--ux-line`        | `var(--border)`                       | Viền hairline         |
| `--ux-line-2`      | `var(--border-strong)`                | Viền rõ cho control   |
| `--ux-accent`      | `var(--green)`                        | Xanh trà chủ đạo      |
| `--ux-accent-2`    | `var(--good)`                         | Xanh tích cực         |
| `--ux-accent-soft` | `var(--green-soft)`                   | Nền nhấn nhẹ          |
| `--ux-accent-ink`  | `#ffffff`                             | Chữ trên nền accent   |
| `--ux-mint`        | `var(--good)`                         | Trạng thái hoàn thành |
| `--ux-warn`        | `var(--warn)`                         | Cảnh báo              |
| `--ux-danger`      | `var(--bad)`                          | Lỗi / nguy hiểm       |

---

## 4. Thành phần dùng chung & Quy ước bố cục

1. **Shell điều hướng:**
   - **Desktop (`>=850px`):** Sidebar cố định `232px` (mở rộng `248px` ở `>=1150px`), topbar sticky `64px` có breadcrumb + nút thông báo, vùng nội dung tối đa `1440px`.
   - **Mobile (`<850px`):** Topbar `56px–60px` + Bottom Navigation cố định đáy hỗ trợ `env(safe-area-inset-bottom)`.
   - **Admin Mobile (`admin-mobile.css`):** Sử dụng đồng bộ palette giấy ấm & xanh trà `--green` từ `:root` (không dùng nền xám lạnh tách biệt).
2. **Components chuẩn (`apps/web/src/components/ui.tsx`, `lucian.tsx`, `staff-ui.tsx`):**
   - `Button` (`primary | secondary | ghost | danger`, `sm | md | lg`, `min-height: 44px` mặc định trên mobile, `40px` trên desktop).
   - `Panel`, `Badge`, `Empty`, `Field`, `Dialog` (modal trên `>=640px`, bottom sheet trên `<640px`).
   - Lucian elements: `#014` (`ProgressRing`), `#072` (`InlineAlertBanner`), `#074` (`NotificationBellButton` & `NotificationCenter`), `#403` (`LucianSignInForm`), `#408` (`AccountMenu`), `#416` (`SegmentedTabs`), `#433` (`SwitchControl`), `#435` (`LucianToast`), `#439` (`LucianSkeletonGrid`), `#462` (`SwipeClockInButton`), `#470` (`UndoToast`).
3. **Biểu đồ (`Recharts`):**
   - `DashboardHoursChart` và `ReportHoursChart` dùng chung màu đường `#1d4d3a`, lưới `#e2dcd0`, nhãn trục `#55645b` (`12px`), tooltip nền `var(--surface)` bo `12px`.

## 5. Phạm vi đã kiểm chứng & Ghi chú

- **Đã kiểm chứng:** Toàn bộ token màu, typography, spacing và component tương ứng trực tiếp với `apps/web/src/style.css`, `apps/web/src/admin-mobile.css`, `apps/web/src/components/*`.
- **Chưa áp dụng:** Chế độ Dark mode động (ứng dụng hiện cố định `color-scheme: light` trên nền giấy trà ấm).
