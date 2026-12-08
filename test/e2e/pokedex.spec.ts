import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('https://pokeapi.co/**', route => route.fulfill({ status: 404, body: '{}' }))
})

test.describe('pokédex', () => {
  test('should show the brand, the section switch and the species grid', async ({ page }) => {
    await page.goto('/')

    await expect(page.locator('.hud-brand-name')).toHaveText('AÑIL DEX')
    await expect(page.getByRole('button', { name: 'Pokédex', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Mi partida', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Página siguiente' })).toBeVisible()
  })

  test('should open the sheet of a species found with the search box', async ({ page }) => {
    await page.goto('/')

    await page.getByLabel('Buscar Pokémon por nombre o número').fill('pikachu')
    await page.getByRole('option', { name: /Pikachu/ }).first().click()

    await expect(page.locator('.sheet')).toBeVisible()
    await expect(page.locator('.sheet-back')).toContainText('Pikachu')
    await expect(page.locator('.sheet-stats')).toBeVisible()
    await expect(page.locator('.sheet-moves')).toBeVisible()

    await page.locator('.sheet-back').click()
    await expect(page.locator('.sheet')).toHaveCount(0)
  })

  test('should explain when the search has no matches', async ({ page }) => {
    await page.goto('/')

    await page.getByLabel('Buscar Pokémon por nombre o número').fill('zzzzzz')

    await expect(page.locator('.hud-search-empty')).toContainText('Sin coincidencias')
  })
})
