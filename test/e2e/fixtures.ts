import { expect, test as base } from '@playwright/test'

const LOCAL_ORIGIN = 'http://localhost:4173'

export const test = base.extend<{ isolatedNetwork: void }>({
  isolatedNetwork: [
    async ({ page }, use) => {
      await page.route(
        url => !url.href.startsWith(LOCAL_ORIGIN) && !url.protocol.startsWith('data') && !url.protocol.startsWith('blob'),
        route => {
          if (route.request().url().startsWith('https://pokeapi.co/')) return route.fulfill({ status: 404, body: '{}' })
          return route.abort()
        }
      )
      await use()
    },
    { auto: true }
  ]
})

export { expect }
