import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { LogOut } from 'lucide-react'
import type { Workspace } from '../../../../packages/contracts/src/index'
import { BrandSoundPreviewCard } from '../components/brand-sound-card'
import { SwitchControl } from '../components/lucian'
import { ConfirmDialog } from '../components/staff-ui'
import { Badge, Button, Dialog, Empty, Field, Panel, SectionTitle, values } from '../components/ui'
import { api, firebaseAuth, initials, isStaff, roleLabels, uploadImage } from '../lib/client'
import type { PushConfig } from '../lib/push'
import type { PageProps, Save } from './operations'

export function usePushDevice(
  token: string,
  push: PushConfig | undefined,
  flash: PageProps['flash'],
  enabled = false,
) {
  const devices = useQuery({
    queryKey: ['devices', token],
    queryFn: () => api<{ id: string; label: string; active: boolean }[]>('devices', token),
    enabled: enabled || Boolean(push),
  })
  const [pushBusy, setPushBusy] = useState(false)
  const needsHomeScreen =
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) &&
    !window.matchMedia('(display-mode: standalone)').matches &&
    !(navigator as Navigator & { standalone?: boolean }).standalone
  const pushHelp = needsHomeScreen
    ? 'Trên iPhone hoặc iPad, mở bằng Safari, chọn Chia sẻ → Thêm vào MH chính, rồi mở ứng dụng từ biểu tượng.'
    : 'Bật thông báo và chọn Cho phép để nhận tin khi đã đóng ứng dụng.'
  const togglePush = async (device?: { id: string; label: string }) => {
    if (!push) return
    setPushBusy(true)
    try {
      if (device) {
        await api(`devices/${device.id}`, token, { method: 'PATCH', body: { active: false } })
        if (localStorage.getItem('cung-tea-push-device') === device.id) {
          localStorage.removeItem('cung-tea-push-device')
        }
      } else {
        if (needsHomeScreen) throw new Error(pushHelp)
        if (!window.isSecureContext || !('Notification' in window) || !('PushManager' in window))
          throw new Error('Thiết bị này cần trình duyệt hỗ trợ thông báo đẩy trên HTTPS.')
        // iOS requires the permission request to start in the tap handler.
        if ((await Notification.requestPermission()) !== 'granted')
          throw new Error('Hãy cho phép thông báo trong cài đặt của thiết bị, rồi thử lại.')
        const { registerPush } = await import('../lib/push')
        const deviceToken = await registerPush(push)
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
  const currentDevice = devices.data?.find(
    (device) => device.active && device.id === localStorage.getItem('cung-tea-push-device'),
  )
  return { devices, currentDevice, needsHomeScreen, pushBusy, pushHelp, togglePush }
}

export function Profile({
  data,
  save,
  token,
  identity,
  flash,
  onLogout,
}: {
  data: Workspace
  save: Save
  token: string
  identity?: { apiKey: string; push?: PushConfig }
  flash: PageProps['flash']
  onLogout: () => void
}) {
  const staff = isStaff(data)
  const [logoutChoice, setLogoutChoice] = useState<'current' | 'all'>()
  const [logoutBusy, setLogoutBusy] = useState(false)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [password, setPassword] = useState(false)
  const push = identity?.push
  const { devices, currentDevice, pushBusy, pushHelp, togglePush } = usePushDevice(token, push, flash, true)
  const revokeSessions = async () => {
    setLogoutBusy(true)
    try {
      await api('sessions/revoke', token, { method: 'POST', body: {} })
      flash('Đã thu hồi phiên trên tất cả thiết bị.')
      onLogout()
    } catch (error) {
      flash((error as Error).message, true)
    } finally {
      setLogoutBusy(false)
    }
  }
  const employee = data.employees.find((e) => e.id === data.me.id)
  return (
    <div className={staff ? 'stack staff-profile' : 'stack'}>
      <Panel className={staff ? 'staff-reference-header' : undefined}>
        {staff && <h1>Cá nhân</h1>}
        <div className="profile-head">
          <span className="avatar">
            {employee?.avatarUrl ? (
              <img src={employee.avatarUrl} alt={data.me.name} decoding="async" />
            ) : (
              initials(data.me.name)
            )}
          </span>
          <div>
            <h2>{data.me.name}</h2>
            <span>
              {data.roles.find((r) => r.code === data.me.role)?.name ??
                roleLabels[data.me.role] ??
                data.me.role}
            </span>
          </div>
          <label className="btn btn-secondary">
            {avatarBusy ? 'Đang tải ảnh…' : 'Đổi ảnh đại diện'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              disabled={avatarBusy}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.currentTarget.value = ''
                if (!file) return
                setAvatarBusy(true)
                void uploadImage(file, token)
                  .then((url) => save('me', { avatarUrl: url }, 'PATCH'))
                  .catch((err) => flash((err as Error).message, true))
                  .finally(() => setAvatarBusy(false))
              }}
            />
          </label>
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
            push &&
            !staff && (
              <Button disabled={pushBusy || Boolean(currentDevice)} onClick={() => void togglePush()}>
                Bật trên thiết bị này
              </Button>
            )
          }
          sub={
            push
              ? pushHelp
              : data.mode === 'demo'
                ? 'Thông báo nội bộ được gửi qua biểu tượng chuông.'
                : 'Thông báo đẩy đang chờ cấu hình. Bạn có thể xem tin trong biểu tượng chuông.'
          }
        />
        {staff && push && (
          <div className="staff-profile-switch">
            <SwitchControl
              label="Thông báo trên thiết bị này"
              checked={Boolean(currentDevice)}
              disabled={pushBusy || devices.isPending}
              onChange={() => void togglePush(currentDevice)}
            />
            <small>
              {pushBusy
                ? 'Đang cập nhật…'
                : currentDevice
                  ? 'Đang bật thông báo đẩy'
                  : 'Đang tắt thông báo đẩy'}
            </small>
          </div>
        )}
        <BrandSoundPreviewCard />
        {devices.data?.length ? (
          <div className="list">
            {devices.data.map((d) => (
              <div className="list-row" key={d.id}>
                <strong>{d.label}</strong>
                <Badge status={d.active ? 'ENOUGH' : 'CANCELLED'}>{d.active ? 'Hoạt động' : 'Đã tắt'}</Badge>
                {push && d.active && (!staff || d.id !== currentDevice?.id) && (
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
        <div className="actions">
          <Button variant="secondary" onClick={() => (staff ? setLogoutChoice('current') : onLogout())}>
            <LogOut size={16} /> Đăng xuất
          </Button>
          <Button
            variant="danger"
            disabled={logoutBusy}
            onClick={() => (staff ? setLogoutChoice('all') : void revokeSessions())}
          >
            Đăng xuất tất cả thiết bị
          </Button>
        </div>
      </Panel>
      {logoutChoice && (
        <ConfirmDialog
          title={logoutChoice === 'all' ? 'Đăng xuất tất cả thiết bị' : 'Đăng xuất'}
          description={
            logoutChoice === 'all'
              ? 'Bạn sẽ cần đăng nhập lại trên tất cả thiết bị.'
              : 'Bạn sẽ cần đăng nhập lại trên thiết bị này.'
          }
          busy={logoutBusy}
          onClose={() => setLogoutChoice(undefined)}
          onConfirm={() => (logoutChoice === 'all' ? void revokeSessions() : onLogout())}
        />
      )}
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
