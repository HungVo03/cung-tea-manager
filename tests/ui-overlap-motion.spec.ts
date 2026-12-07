import { expect, test, type Page } from '@playwright/test'

async function assertNoInputOrButtonOverlap(page: Page, contextLabel: string) {
  const issues = await page.evaluate(() => {
    const sel =
      'input:not([type=hidden]):not([hidden]):not(.u433-in), select, textarea, button, label.btn, a.btn'
    const els = [...document.querySelectorAll(sel)].filter((el) => {
      if (
        el.closest(
          '[inert], [aria-hidden=true], .accordion-body:not(.open), .staff-stock-collapse:not([data-expanded=true])',
        )
      )
        return false
      const st = getComputedStyle(el)
      if (st.display === 'none' || st.visibility === 'hidden' || Number.parseFloat(st.opacity) === 0)
        return false
      const r = el.getBoundingClientRect()
      return r.width > 1 && r.height > 1
    })

    const out: string[] = []
    for (let i = 0; i < els.length; i++) {
      const a = els[i]
      const ra = a.getBoundingClientRect()
      const aTag = a.tagName.toLowerCase()
      if (a.closest('.week-date-picker') && aTag === 'input') continue

      for (let j = i + 1; j < els.length; j++) {
        const b = els[j]
        if (a.contains(b) || b.contains(a)) continue
        if (a.closest('.admin-avatar-stack') && b.closest('.admin-avatar-stack')) continue
        if (
          (a.classList.contains('u403-in') && b.classList.contains('u403-eye')) ||
          (b.classList.contains('u403-in') && a.classList.contains('u403-eye'))
        )
          continue
        const dlgA = a.closest('dialog[open], .notification-panel')
        const dlgB = b.closest('dialog[open], .notification-panel')
        if (dlgA !== dlgB) continue
        const fixedA = !!a.closest(
          '.bottom-nav, .topbar, .admin-v5-settings-save, .today-sticky-footer, .sticky-bulk-bar, .u435-viewport',
        )
        const fixedB = !!b.closest(
          '.bottom-nav, .topbar, .admin-v5-settings-save, .today-sticky-footer, .sticky-bulk-bar, .u435-viewport',
        )
        if (fixedA !== fixedB) continue

        const rb = b.getBoundingClientRect()
        const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left)
        const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
        if (ox > 1 && oy > 1) {
          out.push(
            `OVERLAP(${Math.round(ox)}x${Math.round(oy)}): ${aTag}[${a.getAttribute('name') || a.textContent?.trim().slice(0, 20) || ''}] vs ${b.tagName.toLowerCase()}[${b.getAttribute('name') || b.textContent?.trim().slice(0, 20) || ''}]`,
          )
        }
      }

      if (['input', 'select', 'textarea'].includes(aTag)) {
        const p = a.parentElement
        if (p) {
          const rp = p.getBoundingClientRect()
          if (ra.right > rp.right + 2 || ra.left < rp.left - 2) {
            out.push(`OVERFLOW_PARENT: ${aTag}[${a.getAttribute('name') || a.getAttribute('type') || ''}]`)
          }
        }
      }
    }

    if (document.documentElement.scrollWidth > window.innerWidth) {
      out.push(`H_OVERFLOW: ${document.documentElement.scrollWidth} > ${window.innerWidth}`)
    }
    return out
  })

  expect(issues, contextLabel).toEqual([])
}

for (const vp of [
  { name: '360px', width: 360, height: 800 },
  { name: '390px', width: 390, height: 844 },
  { name: '1280px', width: 1280, height: 800 },
]) {
  test(`không chồng ô nhập hay nút trên mọi màn hình ở ${vp.name}`, async ({ page, request }) => {
    await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
    await page.setViewportSize({ width: vp.width, height: vp.height })

    // 1. Login + Email mẫu (#403 specificity check)
    await page.goto('/')
    await page.getByRole('button', { name: 'Email mẫu', exact: true }).click()
    await assertNoInputOrButtonOverlap(page, `${vp.name} / login-email`)
    const pwPad = await page.locator('.u403-pw .u403-in').evaluate((el) => {
      const cs = getComputedStyle(el)
      return { right: Number.parseFloat(cs.paddingRight), top: Number.parseFloat(cs.paddingTop) }
    })
    expect(pwPad.right).toBeGreaterThanOrEqual(44)
    expect(pwPad.top).toBeGreaterThanOrEqual(18)

    // 2. Owner routes & key dialogs
    await page.getByRole('button', { name: 'Chọn vai trò', exact: true }).click()
    await page.getByRole('button', { name: 'Chủ quán', exact: true }).click()
    await page.waitForSelector('.topbar')
    for (const route of [
      'overview',
      'employees',
      'shifts',
      'shifts/requests',
      'shifts/attendance',
      'shifts/payroll',
      'work',
      'work/stock',
      'more/reports',
      'more/settings',
      'more/notifications',
      'more/security',
    ]) {
      await page.goto(`/#${route}`)
      await page.waitForSelector('.topbar')
      await assertNoInputOrButtonOverlap(page, `${vp.name} / owner / #${route}`)
    }

    // Check #more/settings unit input paddingRight
    await page.goto('/#more/settings')
    const unitPad = await page
      .locator('.admin-v5-unit input')
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).paddingRight))
    expect(unitPad).toBeGreaterThanOrEqual(50)

    // Check #work/stock Tùy chỉnh filter bar
    await page.goto('/#work/stock')
    await page.getByRole('button', { name: 'Tùy chỉnh', exact: true }).click()
    await assertNoInputOrButtonOverlap(page, `${vp.name} / owner / #work/stock-custom`)

    // Check Tạo kỳ lương dialog
    await page.goto('/#shifts/payroll')
    await page
      .getByRole('button', { name: /Tạo kỳ lương/ })
      .first()
      .click()
    await assertNoInputOrButtonOverlap(page, `${vp.name} / dialog / Tạo kỳ lương`)
    await page.keyboard.press('Escape')

    // 3. Staff routes
    await page.evaluate(() => sessionStorage.setItem('cung-tea-session', 'demo-employee-1'))
    await page.reload()
    await page.waitForSelector('.topbar')
    for (const route of ['today', 'shifts', 'shifts/register', 'shifts/payroll', 'history', 'profile']) {
      await page.goto(`/#${route}`)
      await page.waitForSelector('.topbar')
      await assertNoInputOrButtonOverlap(page, `${vp.name} / staff / #${route}`)
    }
  })
}
