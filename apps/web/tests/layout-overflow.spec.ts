import { expect, test } from '@playwright/test'

const roleSuites = [
  {
    token: 'demo-owner',
    role: 'owner',
    routes: [
      'overview',
      'employees',
      'shifts',
      'shifts/attendance',
      'shifts/payroll',
      'work',
      'work/stock',
      'more',
      'more/reports',
      'more/settings',
    ],
  },
  {
    token: 'demo-manager',
    role: 'manager',
    routes: ['overview', 'employees', 'shifts', 'work', 'more'],
  },
  {
    token: 'demo-employee-1',
    role: 'employee',
    routes: ['today', 'shifts', 'shifts/register', 'shifts/payroll', 'history', 'profile'],
  },
]

for (const suite of roleSuites) {
  for (const width of [360, 768, 1440]) {
    test(`${suite.role} không tràn ngang và không bị che đáy ở ${width}px`, async ({ browser, request }) => {
      test.setTimeout(60000)
      await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
      const ctx = await browser.newContext({ viewport: { width, height: 800 } })
      await ctx.addInitScript((token) => sessionStorage.setItem('cung-tea-session', token), suite.token)
      const page = await ctx.newPage()

      for (const route of suite.routes) {
        await page.goto(`/#${route}`)
        await page.locator('main').first().waitFor({ state: 'visible', timeout: 10000 })
        await page
          .locator('.u439-sk')
          .first()
          .waitFor({ state: 'hidden', timeout: 5000 })
          .catch(() => {})
        await page.waitForTimeout(100)

        await page.evaluate(() =>
          window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }),
        )
        const metrics = await page.evaluate(() => {
          const vw = window.innerWidth
          const docOverflow = document.documentElement.scrollWidth > vw + 1
          const bottomNav = document.querySelector('.bottom-nav')
          const main = document.querySelector('main#main, main')
          let occluded = false
          if (bottomNav && main && getComputedStyle(bottomNav).display !== 'none') {
            const navTop = bottomNav.getBoundingClientRect().top
            const last = main.lastElementChild
            if (last && last.getBoundingClientRect().bottom > navTop + 4) {
              occluded = true
            }
          }
          return {
            docOverflow,
            scrollWidth: document.documentElement.scrollWidth,
            vw,
            occluded,
          }
        })

        expect(
          metrics.docOverflow,
          `Tràn ngang tại #${route} (${width}px): ${metrics.scrollWidth} > ${metrics.vw}`,
        ).toBe(false)
        expect(metrics.occluded, `Bị bottom-nav che cuối trang tại #${route} (${width}px)`).toBe(false)
      }

      await ctx.close()
    })
  }
}
