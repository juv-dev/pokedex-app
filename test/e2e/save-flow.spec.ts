import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { asInt, collectPokemon, hashGet, ivarGet, load, symOrStr } from '../../src/lib/marshalCodec.mjs'
import { arr, hash, marshal, obj, str, sym, type MNode } from '../__mocks__/marshalBytes'

const STAT_KEYS = ['HP', 'ATTACK', 'DEFENSE', 'SPECIAL_ATTACK', 'SPECIAL_DEFENSE', 'SPEED']
const stats = (value: number): MNode => hash(STAT_KEYS.map(key => [sym(key), value] as [MNode, MNode]))

function pokemon(species: string, personalId: number): MNode {
  return obj('Pokemon', {
    '@species': sym(species),
    '@level': 50,
    '@personalID': personalId,
    '@nature': sym('HARDY'),
    '@nature_for_stats': null,
    '@shiny': false,
    '@ability': sym('STATIC'),
    '@ability_index': 0,
    '@item': null,
    '@name': null,
    '@iv': stats(0),
    '@ev': stats(0),
    '@moves': arr(obj('Pokemon::Move', { '@id': sym('TACKLE'), '@ppup': 0, '@pp': 35 })),
    '@hp': 1,
    '@totalhp': 1,
    '@attack': 1,
    '@defense': 1,
    '@spatk': 1,
    '@spdef': 1,
    '@speed': 1
  })
}

function saveFile(): Buffer {
  const box = obj('PokemonBox', { '@name': str('Caja 1'), '@pokemon': arr(pokemon('SNORLAX', 2)) })
  const storage = obj('PokemonStorage', { '@boxes': arr(box) })
  const root = obj('Save', { '@party': arr(pokemon('PIKACHU', 1)), '@storage': storage })
  return Buffer.from(marshal(root))
}

test.beforeEach(async ({ page }) => {
  await page.route('https://pokeapi.co/**', route => route.fulfill({ status: 404, body: '{}' }))
})

test.describe('save editing flow', () => {
  test('should import a save, configure a Pokémon and export the edited copy', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Mi partida', exact: true }).click()

    await page.locator('input[type="file"]').setInputFiles({
      name: 'Partida 1.rxdata',
      mimeType: 'application/octet-stream',
      buffer: saveFile()
    })

    await expect(page.locator('.cfg-card')).toHaveCount(2)
    await expect(page.locator('.cfg-title')).toHaveText('Configurar Pokémon')

    await page.locator('.cfg-card').first().click()
    await page.getByRole('button', { name: 'Aplicar set recomendado', exact: true }).click()
    await expect(page.locator('.cfg-panel-save')).toContainText('Guardado localmente')

    await page.getByRole('button', { name: /Revisar 1 cambio/ }).click()
    await expect(page.locator('.rev-title')).toHaveText('Revisa los cambios antes de generar')

    const download = page.waitForEvent('download')
    await page.locator('.rev-confirm').first().click()
    const file = await download
    expect(file.suggestedFilename()).toBe('Pokemon_Anil_optimizado.rxdata')

    const exported = await readFile(await file.path())
    const mons = collectPokemon(load(Uint8Array.from(exported)))
    expect(mons).toHaveLength(2)

    const edited = mons.find((m: { node: unknown }) => asInt(ivarGet(m.node, '@personalID')) === 1)!
    const untouched = mons.find((m: { node: unknown }) => asInt(ivarGet(m.node, '@personalID')) === 2)!

    const evs = STAT_KEYS.map(key => asInt(hashGet(ivarGet(edited.node, '@ev'), key)))
    expect(evs.reduce((sum: number, value: number | null) => sum + (value ?? 0), 0)).toBeGreaterThan(0)
    expect((ivarGet(edited.node, '@moves') as { items: unknown[] }).items).toHaveLength(4)
    expect(symOrStr(ivarGet(edited.node, '@species'))).toBe('PIKACHU')

    const untouchedEvs = STAT_KEYS.map(key => asInt(hashGet(ivarGet(untouched.node, '@ev'), key)))
    expect(untouchedEvs).toEqual([0, 0, 0, 0, 0, 0])
    expect((ivarGet(untouched.node, '@moves') as { items: unknown[] }).items).toHaveLength(1)
  })

  test('should reject a file that is not a Marshal save', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Mi partida', exact: true }).click()

    await page.locator('input[type="file"]').setInputFiles({
      name: 'notes.rxdata',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('this is not a save')
    })

    await expect(page.getByText('El archivo no contiene Pokémon o es de una versión de Essentials no compatible.')).toBeVisible()
    await expect(page.locator('.cfg-card')).toHaveCount(0)
  })
})
