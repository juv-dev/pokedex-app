import { describe, expect, it } from 'vitest'
import {
  hudThemeFor, hudThemeVars, rampFor, typeChipBg, typeChipText, typeFg, typeGradient
} from '../../../src/hudTheme'

describe('type ramps', () => {
  it('should return the ramp of a known type and a neutral ramp otherwise', () => {
    expect(rampFor('fire')).toEqual(['#ff9d4d', '#e2651a', '#2a1000'])
    expect(rampFor('unknown')).toEqual(['#9d97c9', '#5f5990', '#12102b'])
    expect(rampFor(undefined)).toEqual(['#9d97c9', '#5f5990', '#12102b'])
    expect(rampFor('')).toEqual(['#9d97c9', '#5f5990', '#12102b'])
  })

  it('should derive the gradient, foreground and chip colours from the ramp', () => {
    expect(typeGradient('water')).toBe('linear-gradient(180deg,#6fbcff,#2a6fd6)')
    expect(typeFg('water')).toBe('#04203f')
    expect(typeChipText('water')).toBe('#6fbcff')
    expect(typeChipBg('water')).toBe('rgba(' + [42 * 0.26 + 22 * 0.74, 111 * 0.26 + 20 * 0.74, 214 * 0.26 + 46 * 0.74].map(Math.round).join(',') + ',.92)')
  })
})

describe('hudThemeFor', () => {
  it('should theme the panel after the first type', () => {
    const theme = hudThemeFor(['grass', 'poison'])
    expect(theme).toMatchObject({ light: '#9fe07a', dark: '#4e9c2c', fg: '#0f2c08', grad: 'linear-gradient(180deg,#9fe07a,#4e9c2c)' })
    expect(theme.glow).toBe('rgba(159,224,122,.32)')
    for (const key of ['panel', 'card1Top', 'card1Bot', 'card2Top', 'card2Bot', 'bgA', 'bgB', 'bgC'] as const) {
      expect(theme[key]).toMatch(/^rgba\(\d+,\d+,\d+,\.\d+\)$/)
    }
  })

  it('should fall back to the neutral theme without types', () => {
    expect(hudThemeFor(undefined).light).toBe('#9d97c9')
    expect(hudThemeFor([]).dark).toBe('#5f5990')
  })
})

describe('hudThemeVars', () => {
  it('should expose every theme value as a CSS custom property', () => {
    const vars = hudThemeVars(['fire'])
    expect(Object.keys(vars)).toEqual([
      '--th-light', '--th-dark', '--th-fg', '--th-grad', '--th-glow', '--th-panel', '--th-card1-top',
      '--th-card1-bot', '--th-card2-top', '--th-card2-bot', '--th-bg-a', '--th-bg-b', '--th-bg-c'
    ])
    expect(vars['--th-light']).toBe('#ff9d4d')
    expect(vars['--th-grad']).toBe(hudThemeFor(['fire']).grad)
  })
})
