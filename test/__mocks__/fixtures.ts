import type { AnilMoveData } from '../../src/lib/anilData'
import type { DexNode, LevelMove, TemplateCardVM } from '../../src/lib/types'

export function anilMove(over: Partial<AnilMoveData> = {}): AnilMoveData {
  return {
    name: 'Move', type: 'normal', category: 'Status', power: null, accuracy: null, pp: null,
    description: '', functionCode: '000', flags: [], priority: 0, target: 'NearOther', effectChance: null,
    ...over
  }
}

export function levelMove(over: Partial<LevelMove> = {}): LevelMove {
  return {
    name: 'TACKLE', label: 'Tackle', power: 40, accuracy: 100, type: 'normal', damage_class: 'physical', level: 1,
    ...over
  }
}

export function dexNode(over: Partial<DexNode> = {}): DexNode {
  return {
    internalName: 'VENUSAUR', parentInternalName: null, dexNum: 3, displayName: 'Venusaur', genus: 'Semilla',
    flavorText: '', weightKg: '100.0', heightM: '2.0', evoLabel: '', stageKind: 'base', sprite: '/s.png',
    types: ['grass', 'poison'],
    stats: { hp: 80, attack: 82, defense: 83, 'special-attack': 100, 'special-defense': 100, speed: 80 },
    moveRefs: [], pokeMoves: [],
    abilities: [{ ability: { name: 'overgrow', url: '' }, is_hidden: false }],
    genderRate: 1, captureRate: 45, baseHappiness: 70, baseExperience: 263,
    eggGroups: [{ name: 'monster', url: '' }], isMega: false, megaStone: null, speciesSlug: 'venusaur', isCustom: false,
    ...over
  }
}

export function templateCard(over: Partial<TemplateCardVM> = {}): TemplateCardVM {
  return {
    tier: 'optimo', tierLabel: 'Óptimo', roleId: 'wall-physical', roleLabel: 'Muro físico',
    abilityDisplay: '', itemDisplay: '', natureDisplay: '', natureKey: 'TIMID',
    evs: [0, 0, 0, 0, 0, 0], ivs: [31, 31, 31, 31, 31, 31], moves: [], moveIds: [],
    justification: '', note: '', bannerText: '', isPrimary: true, alternatives: [],
    ...over
  }
}
