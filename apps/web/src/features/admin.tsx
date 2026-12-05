import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bell, ClipboardList, Download, HardDrive, LogOut, Pencil, Plus, ShieldCheck } from 'lucide-react'
import type { Dashboard, Tables, Workspace } from '../../../../packages/contracts/src/index'
import { permissions } from '../../../../packages/contracts/src/permissions'
import { Badge, Button, Dialog, Empty, Field, Panel, SectionTitle, Tabs, values } from '../components/ui'
import { api, date, download, firebaseAuth, initials, money, number, roleLabels, time } from '../lib/client'
import type { PushConfig } from '../lib/push'
import { FormActions, StockReports, useForm, type PageProps } from './operations'
const rightLabels = {
  employees: 'Nhân viên',
  shifts: 'Ca làm',
  attendance: 'Chấm công',
  payroll: 'Tiền lương',
  work: 'Công việc',
  settings: 'Cấu hình và tự động hóa',
  reports: 'Báo cáo',
}

export function Work(props: PageProps & { initialTab?: string }) {
  const { data, save } = props
  const [tab, setTab] = useState(props.initialTab ?? 'Checklist')
  const [edit, setEdit] = useState<Tables['Ingredients'][number] | 'new'>()
  const [template, setTemplate] = useState<Tables['ChecklistTemplates'][number] | 'new'>()
  const ingredient = edit === 'new' ? undefined : edit
  const current = template === 'new' ? undefined : template
  const close = () => {
    setEdit(undefined)
    setTemplate(undefined)
  }
  const { busy, submit } = useForm(save, close)
  const [day, setDay] = useState(data.today)
  const shifts = data.shifts.filter((x) => x.date === day)
  return (
    <div className="stack">
      <Tabs
        tabs={['Checklist', 'Mẫu checklist', 'Nguyên liệu', 'Báo cáo nguyên liệu']}
        current={tab}
        onChange={setTab}
      />
      {tab === 'Checklist' && (
        <Panel>
          <SectionTitle
            title="Tiến độ checklist"
            sub="Theo dõi công việc theo ca."
            action={
              <input
                type="date"
                aria-label="Ngày checklist"
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            }
          />
          {!shifts.length && <Empty />}
          {shifts.map((s) => (
            <div className="shift-day" key={s.id}>
              <h3>
                <ClipboardList size={17} /> {s.name} · {time(s.startsAt)} – {time(s.endsAt)}
              </h3>
              <div className="list">
                {data.items
                  .filter(
                    (i) =>
                      i.active &&
                      data.checklists.some(
                        (c) => c.active && c.templateId === s.templateId && c.id === i.checklistId,
                      ),
                  )
                  .map((i) => {
                    const r = data.results.find((r) => r.shiftId === s.id && r.itemId === i.id)
                    return (
                      <div className="list-row" key={i.id}>
                        <div>
                          <strong>{i.name}</strong>
                          {r && (
                            <small>
                              {data.employees.find((e) => e.id === r.employeeId)?.name ?? 'Nhân viên'} ·{' '}
                              {time(r.updatedAt)} {r.note && `· ${r.note}`}
                            </small>
                          )}
                        </div>
                        <Badge status={r?.status ?? 'PENDING'}>{r ? undefined : 'Chưa thực hiện'}</Badge>
                      </div>
                    )
                  })}
              </div>
            </div>
          ))}
        </Panel>
      )}
      {tab === 'Mẫu checklist' && (
        <Panel>
          <SectionTitle
            title="Mẫu checklist theo ca"
            action={
              <Button onClick={() => setTemplate('new')}>
                <Plus size={16} /> Thêm mẫu
              </Button>
            }
          />
          <div className="list">
            {data.checklists.map((c) => (
              <div className="list-row" key={c.id}>
                <div>
                  <strong>{c.name}</strong>
                  <small>
                    {data.items.filter((i) => i.active && i.checklistId === c.id).length} công việc
                  </small>
                </div>
                <Button variant="ghost" onClick={() => setTemplate(c)}>
                  <Pencil size={16} /> Sửa
                </Button>
              </div>
            ))}
          </div>
        </Panel>
      )}
      {tab === 'Nguyên liệu' && (
        <Panel>
          <SectionTitle
            title="Danh mục nguyên liệu"
            sub={`${data.ingredients.filter((i) => i.active).length} mặt hàng đang theo dõi`}
            action={
              <Button onClick={() => setEdit('new')}>
                <Plus size={16} /> Thêm nguyên liệu
              </Button>
            }
          />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Nguyên liệu</th>
                  <th>Nhóm</th>
                  <th>Đơn vị</th>
                  <th>Ngưỡng tối thiểu</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {data.ingredients.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <strong>{i.name}</strong>
                    </td>
                    <td>{i.group}</td>
                    <td>{i.unit}</td>
                    <td>{i.minimum}</td>
                    <td>
                      <Badge status={i.active ? 'ENOUGH' : 'CANCELLED'}>
                        {i.active ? 'Đang theo dõi' : 'Đã ngừng'}
                      </Badge>
                    </td>
                    <td>
                      <Button variant="ghost" onClick={() => setEdit(i)} aria-label={`Sửa ${i.name}`}>
                        <Pencil size={16} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      {tab === 'Báo cáo nguyên liệu' && <StockReports data={data} />}
      {edit && (
        <Dialog title={ingredient ? 'Sửa nguyên liệu' : 'Thêm nguyên liệu'} onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              submit(
                `ingredients${ingredient ? `/${ingredient.id}` : ''}`,
                {
                  name: v.name,
                  group: v.group,
                  unit: v.unit,
                  minimum: Number(v.minimum),
                  active: v.active === 'on',
                  version: ingredient?.version,
                },
                ingredient ? 'PATCH' : 'POST',
              )
            }}
          >
            <Field label="Tên nguyên liệu">
              <input name="name" required defaultValue={ingredient?.name} />
            </Field>
            <Field label="Nhóm">
              <input name="group" required defaultValue={ingredient?.group} />
            </Field>
            <div className="form-grid">
              <Field label="Đơn vị">
                <input name="unit" required defaultValue={ingredient?.unit} />
              </Field>
              <Field label="Ngưỡng tối thiểu">
                <input
                  type="number"
                  min={0}
                  step="any"
                  name="minimum"
                  required
                  defaultValue={ingredient?.minimum ?? 1}
                />
              </Field>
            </div>
            <label className="checkbox">
              <input type="checkbox" name="active" defaultChecked={ingredient?.active ?? true} /> Theo dõi
              nguyên liệu
            </label>
            <FormActions busy={busy} close={close} />
          </form>
        </Dialog>
      )}
      {template && (
        <Dialog title={current ? 'Sửa mẫu checklist' : 'Thêm mẫu checklist'} onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              submit(
                `checklists${current ? `/${current.id}` : ''}`,
                {
                  name: v.name,
                  templateId: v.shift,
                  items: String(v.items)
                    .split('\n')
                    .map((x) => x.trim())
                    .filter(Boolean),
                  version: current?.version,
                },
                current ? 'PATCH' : 'POST',
              )
            }}
          >
            <Field label="Tên mẫu">
              <input name="name" required defaultValue={current?.name} />
            </Field>
            <Field label="Mẫu ca">
              <select name="shift" defaultValue={current?.templateId}>
                {data.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Công việc, mỗi dòng một mục">
              <textarea
                name="items"
                rows={6}
                required
                defaultValue={data.items
                  .filter((x) => x.checklistId === current?.id && x.active)
                  .map((x) => x.name)
                  .join('\n')}
              />
            </Field>
            <FormActions busy={busy} close={close} />
          </form>
        </Dialog>
      )}
    </div>
  )
}
export function More(
  props: PageProps & { identity?: { apiKey: string; push?: PushConfig }; onLogout: () => void },
) {
  const { data, save, token, flash, identity, onLogout } = props
  const [tab, setTab] = useState('Báo cáo')
  const [days, setDays] = useState(7)
  const [employee, setEmployee] = useState('')
  const [dialog, setDialog] = useState<'reset' | 'restore'>()
  const [file, setFile] = useState<File>()
  const close = () => {
    setDialog(undefined)
    setFile(undefined)
  }
  const { busy, submit } = useForm(save, close)
  const owner = data.me.role === 'OWNER'
  const settings = data.settings
  const report = useQuery({
    queryKey: ['report', token, days, employee],
    queryFn: () =>
      api<Dashboard>(
        `dashboard?days=${days}${employee ? `&employee=${encodeURIComponent(employee)}` : ''}`,
        token,
      ),
    enabled: tab === 'Báo cáo' && !!data.dashboard,
  })
  const exportFile = (kind: string) => void download(kind, token).catch((e) => flash(e.message, true))
  const updateSettings = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = values(e)
    void save(
      'settings',
      {
        ...settings,
        name: v.name,
        address: v.address,
        lateGrace: Number(v.lateGrace),
        registrationDays: Number(v.registrationDays),
        autoSchedule: v.autoSchedule === 'on',
        checkoutReminder: v.checkoutReminder === 'on',
        gpsEnabled: v.gpsEnabled === 'on',
        networkEnabled: v.networkEnabled === 'on',
        latitude: Number(v.latitude),
        longitude: Number(v.longitude),
        radius: Number(v.radius),
        allowedIps: String(v.allowedIps ?? '')
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      },
      'PATCH',
    )
  }
  return (
    <div className="stack">
      <Tabs
        tabs={[
          'Báo cáo',
          ...(settings ? ['Cấu hình', 'Tự động hóa', 'Thông báo'] : []),
          ...(owner ? ['Dữ liệu', 'Bảo mật'] : []),
          'Tài khoản',
          'Hệ thống',
        ]}
        current={tab}
        onChange={setTab}
      />
      {tab === 'Báo cáo' && (
        <Panel>
          <SectionTitle title="Báo cáo tổng hợp" sub="Giờ công, chi phí và tình trạng vận hành." />
          <div className="toolbar">
            <Field label="Khoảng thời gian">
              <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                <option value={1}>Hôm nay</option>
                <option value={7}>7 ngày qua</option>
                <option value={30}>30 ngày qua</option>
              </select>
            </Field>
            <Field label="Nhân viên">
              <select value={employee} onChange={(e) => setEmployee(e.target.value)}>
                <option value="">Tất cả</option>
                {data.employees.map((e) => (
                  <option value={e.id} key={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {report.data ? (
            <>
              <div className="pay-summary">
                <div>
                  <small>Giờ công đã ghi nhận</small>
                  <strong>{number(report.data.hours)} giờ</strong>
                </div>
                <div>
                  <small>Lương cơ bản ước tính</small>
                  <strong>{money(report.data.payroll)}</strong>
                </div>
              </div>
              <div className="report-bars">
                {report.data.chart.map((x) => (
                  <div key={x.date}>
                    <span>{date(x.date, { day: '2-digit', month: '2-digit' })}</span>
                    <progress
                      max={Math.max(1, ...report.data.chart.map((p) => p.hours))}
                      value={x.hours}
                      aria-label="Giờ công"
                    />
                    <strong>{number(x.hours)} giờ</strong>
                  </div>
                ))}
              </div>
              <div className="actions">
                <Button
                  variant="secondary"
                  onClick={() =>
                    exportFile(
                      `attendance?days=${days}${employee ? `&employee=${encodeURIComponent(employee)}` : ''}`,
                    )
                  }
                >
                  <Download size={16} /> Excel giờ công
                </Button>
                <Button variant="secondary" onClick={() => exportFile(`stock?days=${days}`)}>
                  <Download size={16} /> Excel nguyên liệu
                </Button>
              </div>
            </>
          ) : (
            <Empty>
              {report.isError
                ? 'Không thể tải báo cáo.'
                : report.isFetching
                  ? 'Đang tải báo cáo…'
                  : 'Chưa được cấp quyền xem báo cáo.'}
            </Empty>
          )}
        </Panel>
      )}
      {tab === 'Cấu hình' && settings && (
        <Panel>
          <SectionTitle title="Thiết lập cửa hàng" />
          <form className="settings-form" key={settings.version} onSubmit={updateSettings}>
            <div className="form-grid">
              <Field label="Tên cửa hàng">
                <input name="name" defaultValue={settings.name} required />
              </Field>
              <Field label="Địa chỉ">
                <input name="address" defaultValue={settings.address} />
              </Field>
              <Field label="Số phút cho phép đi muộn">
                <input type="number" min={0} max={120} name="lateGrace" defaultValue={settings.lateGrace} />
              </Field>
              <Field label="Mở đăng ký trước (ngày)">
                <input
                  type="number"
                  min={1}
                  max={60}
                  name="registrationDays"
                  defaultValue={settings.registrationDays}
                />
              </Field>
            </div>
            <label className="checkbox">
              <input type="checkbox" name="autoSchedule" defaultChecked={settings.autoSchedule} /> Tự tạo lịch
              tuần
            </label>
            <label className="checkbox">
              <input type="checkbox" name="checkoutReminder" defaultChecked={settings.checkoutReminder} />{' '}
              Nhắc chấm công ra
            </label>
            <label className="checkbox">
              <input type="checkbox" name="gpsEnabled" defaultChecked={settings.gpsEnabled} /> Xác minh vị trí
              khi chấm công
            </label>
            <div className="form-grid">
              <Field label="Vĩ độ">
                <input
                  type="number"
                  step="any"
                  min={-90}
                  max={90}
                  name="latitude"
                  defaultValue={settings.latitude}
                />
              </Field>
              <Field label="Kinh độ">
                <input
                  type="number"
                  step="any"
                  min={-180}
                  max={180}
                  name="longitude"
                  defaultValue={settings.longitude}
                />
              </Field>
              <Field label="Bán kính cho phép (m)">
                <input type="number" min={1} max={10000} name="radius" defaultValue={settings.radius} />
              </Field>
            </div>
            <label className="checkbox">
              <input type="checkbox" name="networkEnabled" defaultChecked={settings.networkEnabled} /> Chỉ cho
              phép mạng cửa hàng
            </label>
            <Field label="Địa chỉ IPv4 công cộng, ngăn cách bằng dấu phẩy">
              <input
                name="allowedIps"
                defaultValue={settings.allowedIps.join(', ')}
                placeholder="Nhập địa chỉ IPv4"
              />
            </Field>
            <Button type="submit">Lưu cấu hình</Button>
          </form>
        </Panel>
      )}
      {tab === 'Tự động hóa' && (
        <Panel>
          <SectionTitle
            title="Tự động hóa cửa hàng"
            sub="Tạo lịch và nhắc việc dựa trên lịch làm hiện tại."
            action={<Button onClick={() => void save('jobs', {})}>Chạy tác vụ ngay</Button>}
          />
          <div className="list">
            {[
              'Tạo lịch tuần mới',
              'Thông báo mở đăng ký',
              'Nhắc vào ca trước 30 phút',
              'Nhắc báo cáo nguyên liệu sau 15 phút',
              'Nhắc checklist trước khi kết thúc ca',
              'Nhắc chấm công ra',
              'Tổng hợp giờ công và lương theo dữ liệu',
            ].map((x) => (
              <div className="list-row" key={x}>
                <span>{x}</span>
              </div>
            ))}
          </div>
        </Panel>
      )}
      {tab === 'Thông báo' && (
        <Panel>
          <SectionTitle title="Gửi thông báo toàn cửa hàng" action={<Bell size={20} />} />
          <form
            className="settings-form"
            onSubmit={(e) => {
              e.preventDefault()
              const form = e.currentTarget
              const v = values(e)
              void save('notifications', { title: v.title, body: v.body }).then((ok) => {
                if (ok) form.reset()
              })
            }}
          >
            <Field label="Tiêu đề">
              <input name="title" required maxLength={150} />
            </Field>
            <Field label="Nội dung">
              <textarea name="body" required maxLength={1000} />
            </Field>
            <Button type="submit">Gửi thông báo</Button>
          </form>
        </Panel>
      )}
      {tab === 'Dữ liệu' && (
        <Panel>
          <SectionTitle
            title="Dữ liệu và sao lưu"
            sub="Tải xuống bản sao đầy đủ của cửa hàng."
            action={<HardDrive size={21} />}
          />
          <div className="actions">
            <Button onClick={() => exportFile('backup')}>
              <Download size={16} /> Tải bản sao lưu
            </Button>
            <Button variant="secondary" onClick={() => setDialog('restore')}>
              Khôi phục từ tệp
            </Button>
            {data.mode === 'demo' && (
              <Button variant="danger" onClick={() => setDialog('reset')}>
                Khôi phục dữ liệu mẫu
              </Button>
            )}
          </div>
        </Panel>
      )}
      {tab === 'Bảo mật' && (
        <>
          <Panel>
            <SectionTitle title="Phân quyền quản lý" action={<ShieldCheck size={20} />} />
            <form
              className="settings-form"
              onSubmit={(e) => {
                e.preventDefault()
                void save(
                  'roles/MANAGER',
                  { permissions: new FormData(e.currentTarget).getAll('rights') },
                  'PATCH',
                )
              }}
            >
              {permissions.map((p) => (
                <label className="checkbox" key={p}>
                  <input
                    type="checkbox"
                    name="rights"
                    value={p}
                    defaultChecked={data.permissions.some((x) => x.key === p && x.enabled)}
                  />{' '}
                  {rightLabels[p]}
                </label>
              ))}
              <Button type="submit">Lưu quyền</Button>
            </form>
          </Panel>
          <Panel>
            <SectionTitle title="Nhật ký thay đổi" />
            {data.audit.length ? (
              <div className="list">
                {data.audit.slice(0, 20).map((a) => (
                  <div className="list-row" key={a.id}>
                    <div>
                      <strong>{a.action}</strong>
                      <small>{a.detail}</small>
                    </div>
                    <span>
                      {date(a.createdAt)} {time(a.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <Empty />
            )}
          </Panel>
        </>
      )}
      {tab === 'Tài khoản' && (
        <Profile data={data} token={token} identity={identity} flash={flash} onLogout={onLogout} />
      )}
      {tab === 'Hệ thống' && (
        <Panel>
          <SectionTitle title="Thông tin hệ thống" />
          <dl className="definition">
            <dt>Phiên bản</dt>
            <dd>2.0.0</dd>
            <dt>Môi trường</dt>
            <dd>{data.mode === 'demo' ? 'DEMO' : 'Chính thức'}</dd>
            <dt>Múi giờ</dt>
            <dd>Việt Nam (UTC+7)</dd>
          </dl>
          <Button variant="secondary" onClick={onLogout}>
            <LogOut size={16} /> Đăng xuất
          </Button>
        </Panel>
      )}
      {dialog && (
        <Dialog
          title={dialog === 'reset' ? 'Khôi phục dữ liệu mẫu' : 'Khôi phục bản sao lưu'}
          onClose={close}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (dialog === 'reset') {
                submit('demo-reset', {})
                return
              }
              if (file)
                void file
                  .text()
                  .then((text) => submit('restore', JSON.parse(text)))
                  .catch(() => flash('Tệp sao lưu không hợp lệ.', true))
            }}
          >
            <p>Dữ liệu hiện tại sẽ được thay thế khi bạn xác nhận.</p>
            {dialog === 'restore' && (
              <Field label="Chọn bản sao lưu JSON">
                <input
                  type="file"
                  accept=".json,application/json"
                  required
                  onChange={(e) => setFile(e.target.files?.[0])}
                />
              </Field>
            )}
            <FormActions busy={busy} close={close} label="Xác nhận khôi phục" />
          </form>
        </Dialog>
      )}
    </div>
  )
}
export function Profile({
  data,
  token,
  identity,
  flash,
  onLogout,
}: {
  data: Workspace
  token: string
  identity?: { apiKey: string; push?: PushConfig }
  flash: PageProps['flash']
  onLogout: () => void
}) {
  const devices = useQuery({
    queryKey: ['devices', token],
    queryFn: () => api<{ id: string; label: string; active: boolean }[]>('devices', token),
  })
  const [password, setPassword] = useState(false)
  const [pushBusy, setPushBusy] = useState(false)
  const push = identity?.push
  const togglePush = async (device?: { id: string; label: string }) => {
    if (!push) return
    setPushBusy(true)
    try {
      const client = await import('../lib/push')
      if (device) {
        await api(`devices/${device.id}`, token, { method: 'PATCH', body: { active: false } })
        if (localStorage.getItem('cung-tea-push-device') === device.id) {
          await client.disablePush(push)
          localStorage.removeItem('cung-tea-push-device')
        }
      } else {
        const { token: deviceToken } = await client.enablePush(push, flash)
        const result = await api<{ id: string }>('devices', token, {
          method: 'POST',
          body: { token: deviceToken, label: 'Trình duyệt web', active: true },
        })
        localStorage.setItem('cung-tea-push-device', result.id)
      }
      await devices.refetch()
      flash(device ? 'Đã tắt thiết bị.' : 'Đã bật thông báo đẩy.')
    } catch (error) {
      flash((error as Error).message, true)
    } finally {
      setPushBusy(false)
    }
  }
  const employee = data.employees.find((e) => e.id === data.me.id)
  return (
    <div className="stack">
      <Panel>
        <div className="profile-head">
          <span className="avatar">{initials(data.me.name)}</span>
          <div>
            <h2>{data.me.name}</h2>
            <span>{roleLabels[data.me.role]}</span>
          </div>
        </div>
        <dl className="definition">
          <dt>Email tài khoản</dt>
          <dd>{data.me.email}</dd>
          <dt>Điện thoại</dt>
          <dd>{employee?.phone || 'Chưa cập nhật'}</dd>
        </dl>
        {identity && (
          <Button variant="secondary" onClick={() => setPassword(true)}>
            Đổi mật khẩu
          </Button>
        )}
      </Panel>
      <Panel>
        <SectionTitle
          title="Thiết bị và thông báo"
          action={
            push && (
              <Button disabled={pushBusy} onClick={() => void togglePush()}>
                Bật trên thiết bị này
              </Button>
            )
          }
          sub={
            data.mode === 'demo'
              ? 'Thông báo nội bộ được gửi qua biểu tượng chuông.'
              : 'Thiết bị nhận thông báo được liên kết với tài khoản của bạn.'
          }
        />
        {devices.data?.length ? (
          <div className="list">
            {devices.data.map((d) => (
              <div className="list-row" key={d.id}>
                <strong>{d.label}</strong>
                <Badge status={d.active ? 'ENOUGH' : 'CANCELLED'}>{d.active ? 'Hoạt động' : 'Đã tắt'}</Badge>
                {push && d.active && (
                  <Button variant="secondary" disabled={pushBusy} onClick={() => void togglePush(d)}>
                    Tắt
                  </Button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <Empty>Chưa có thiết bị nhận thông báo đẩy.</Empty>
        )}
      </Panel>
      <Panel>
        <SectionTitle title="Cài đặt tài khoản" />
        <Button variant="secondary" onClick={onLogout}>
          <LogOut size={16} /> Đăng xuất
        </Button>
      </Panel>
      {password && identity && (
        <Dialog title="Đổi mật khẩu" onClose={() => setPassword(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void firebaseAuth(identity.apiKey, 'update', {
                idToken: token,
                password: values(e).password,
                returnSecureToken: true,
              })
                .then(() => {
                  flash('Đã đổi mật khẩu. Hãy đăng nhập lại.')
                  onLogout()
                })
                .catch((e) => flash(e.message, true))
            }}
          >
            <Field label="Mật khẩu mới">
              <input name="password" type="password" minLength={6} required autoComplete="new-password" />
            </Field>
            <Button type="submit">Đổi mật khẩu</Button>
          </form>
        </Dialog>
      )}
    </div>
  )
}
