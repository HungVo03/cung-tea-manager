import { getApp, getApps, initializeApp } from 'firebase/app'
import { getMessaging, getToken, isSupported } from 'firebase/messaging'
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
export async function registerPush(config: PushConfig) {
  const messaging = await client(config)
  const registration = await navigator.serviceWorker.register('/sw.js')
  await navigator.serviceWorker.ready
  const token = await getToken(messaging, {
    vapidKey: config.vapidKey,
    serviceWorkerRegistration: registration,
  })
  if (!token) throw new Error('Không lấy được mã thiết bị từ Firebase.')
  return token
}
