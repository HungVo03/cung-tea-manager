import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const script = readFileSync(new URL('../apps/web/public/sw.js', import.meta.url), 'utf8')

function worker() {
  const handlers = new Map<string, (event: unknown) => void>()
  const showNotification = vi.fn().mockResolvedValue(undefined)
  const openWindow = vi.fn().mockResolvedValue(undefined)
  runInNewContext(script, {
    self: {
      addEventListener: (name: string, handle: (event: unknown) => void) => handlers.set(name, handle),
      registration: { showNotification },
      clients: { openWindow },
    },
  })
  return { handlers, showNotification, openWindow }
}

describe('phone notification worker', () => {
  it('shows FCM notifications when the app has no open tab and deduplicates delivery by tag', async () => {
    const { handlers, showNotification } = worker()
    const waitUntil = vi.fn()
    handlers.get('push')?.({
      data: {
        json: () => ({
          notification: { title: 'Lịch làm mới', body: 'Bạn có ca mới', tag: 'notice-1' },
          data: { page: 'shifts' },
        }),
      },
      waitUntil,
    })
    await waitUntil.mock.calls[0]?.[0]
    expect(showNotification).toHaveBeenCalledWith('Lịch làm mới', {
      body: 'Bạn có ca mới',
      icon: '/icon-192.png',
      tag: 'notice-1',
      data: { page: 'shifts' },
    })
  })

  it('ignores a malformed push payload', () => {
    const { handlers, showNotification } = worker()
    const json = () => JSON.parse('not JSON')
    expect(() => handlers.get('push')?.({ data: { json } })).not.toThrow()
    expect(showNotification).not.toHaveBeenCalled()
  })

  it.each([
    ['shifts', '/#shifts'],
    ['https://example.com', '/'],
  ])('opens only app routes from a notification with page %s', async (page, url) => {
    const { handlers, openWindow } = worker()
    const close = vi.fn()
    const waitUntil = vi.fn()
    handlers.get('notificationclick')?.({ notification: { close, data: { page } }, waitUntil })
    await waitUntil.mock.calls[0]?.[0]
    expect(close).toHaveBeenCalled()
    expect(openWindow).toHaveBeenCalledWith(url)
  })
})
