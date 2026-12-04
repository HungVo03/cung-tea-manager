import { getApp, getApps, initializeApp } from 'firebase/app'
import { deleteToken, getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging'
export type PushConfig = {
  apiKey: string
  projectId: string
  appId: string
  messagingSenderId: string
  vapidKey: string
}
async function client(config: PushConfig) {
  if (!(await isSupported())) throw new Error('Trình duyệt chưa hỗ trợ thông báo đẩy.')
  const app = getApps().length ? getApp() : initializeApp(config)
  return getMessaging(app)
}
export async function enablePush(config: PushConfig, notify: (title: string) => void) {
  if ((await Notification.requestPermission()) !== 'granted')
    throw new Error('Cần cấp quyền thông báo cho trình duyệt.')
  const messaging = await client(config)
  const registration = await navigator.serviceWorker.register('/sw.js')
  await navigator.serviceWorker.ready
  const token = await getToken(messaging, {
    vapidKey: config.vapidKey,
    serviceWorkerRegistration: registration,
  })
  if (!token) throw new Error('Không lấy được mã thiết bị từ Firebase.')
  const unsubscribe = onMessage(messaging, (payload) =>
    notify(payload.notification?.title ?? 'Bạn có thông báo mới.'),
  )
  return { token, unsubscribe }
}
export async function disablePush(config: PushConfig) {
  return deleteToken(await client(config))
}
