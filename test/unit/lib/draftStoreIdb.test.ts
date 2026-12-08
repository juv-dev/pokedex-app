import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { IdbBackend, MemoryBackend, createDraftBackend, draftKey, type PokemonDraft } from '../../../src/lib/draftStore'
import type { RecommendedSet } from '../../../src/lib/recommendedSet'

const set: RecommendedSet = {
  source: 'heuristic',
  tier: 'viable',
  referenceFrom: null,
  megaFormName: null,
  base: [60, 78, 135, 91, 85, 36],
  evs: [252, 0, 252, 0, 4, 0],
  ivs: [31, 31, 31, 31, 31, 31],
  moves: [{ id: 'BODYPRESS', pp: 10 }],
  nature: 'RELAXED',
  item: 'LEFTOVERS',
  ability: 'SHELLARMOR'
}

function draft(saveId: string, instanceKey: string, favorite = false): PokemonDraft {
  return {
    saveId,
    instanceKey,
    location: { source: 'box', box: 0, slot: 0 },
    speciesId: 'TURTONATOR',
    selectedFormId: '',
    favorite,
    recommendedSet: set,
    reviewState: 'pending',
    updatedAt: 1
  }
}

describe('IdbBackend', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory()
  })

  it('should return null for a key that was never stored', async () => {
    expect(await new IdbBackend().get('missing')).toBeNull()
  })

  it('should persist a draft and read it back by key', async () => {
    const be = new IdbBackend()
    const d = draft('s1', 'pid:1', true)
    await be.put(draftKey('s1', 'pid:1'), d)
    expect(await be.get(draftKey('s1', 'pid:1'))).toEqual(d)
  })

  it('should overwrite a draft stored under the same key', async () => {
    const be = new IdbBackend()
    await be.put('k', draft('s1', 'a', false))
    await be.put('k', draft('s1', 'a', true))
    expect((await be.get('k'))?.favorite).toBe(true)
  })

  it('should list only the drafts of the requested save', async () => {
    const be = new IdbBackend()
    await be.put('a', draft('s1', 'a'))
    await be.put('b', draft('s1', 'b'))
    await be.put('c', draft('s2', 'c'))
    expect((await be.list('s1')).map(d => d.instanceKey).sort()).toEqual(['a', 'b'])
    expect(await be.list('unknown')).toEqual([])
  })

  it('should remove a single draft without touching the others', async () => {
    const be = new IdbBackend()
    await be.put('a', draft('s1', 'a'))
    await be.put('b', draft('s1', 'b'))
    await be.remove('a')
    expect(await be.get('a')).toBeNull()
    expect(await be.get('b')).not.toBeNull()
  })

  it('should clear every draft of one save and keep the other saves', async () => {
    const be = new IdbBackend()
    await be.put('a', draft('s1', 'a'))
    await be.put('b', draft('s1', 'b'))
    await be.put('c', draft('s2', 'c'))
    await be.clearSave('s1')
    expect(await be.list('s1')).toEqual([])
    expect((await be.list('s2')).map(d => d.instanceKey)).toEqual(['c'])
  })

  it('should reject when the database cannot be opened', async () => {
    globalThis.indexedDB = {
      open: () => {
        const request: { error: Error; onerror?: () => void } = { error: new Error('blocked') }
        queueMicrotask(() => request.onerror?.())
        return request
      }
    } as unknown as IDBFactory
    await expect(new IdbBackend().get('k')).rejects.toThrow('blocked')
  })
})

describe('createDraftBackend', () => {
  it('should create an IndexedDB backend when IndexedDB exists', () => {
    expect(createDraftBackend()).toBeInstanceOf(IdbBackend)
  })

  it('should fall back to the in-memory backend without IndexedDB', () => {
    const original = globalThis.indexedDB
    // @ts-expect-error simulate an environment without IndexedDB
    delete globalThis.indexedDB
    try {
      expect(createDraftBackend()).toBeInstanceOf(MemoryBackend)
    } finally {
      globalThis.indexedDB = original
    }
  })
})
