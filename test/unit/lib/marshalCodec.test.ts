import { describe, expect, it } from 'vitest'
import {
  asInt, asString, bool, buildSymTable, collectPokemon, dump, eachObject, hashGet, hashSetKey,
  hashSetString, int, isNil, isTrue, ivarGet, ivarSet, load, nil, str as codecStr, structuralDiff,
  symNode, symOrStr
} from '../../../src/lib/marshalCodec.mjs'
import {
  arr, bignum, bin, classRef, extended, float, hash, marshal, moduleRef, obj, regexp, str, structOf,
  sym, unknownType, userdef, usrmarshal, wrapped, type MNode
} from '../../__mocks__/marshalBytes'

type CodecNode = Parameters<typeof ivarSet>[0]

const roundtrip = (node: MNode): { before: Uint8Array; after: Uint8Array } => {
  const before = marshal(node)
  return { before, after: dump(load(before)) }
}

describe('marshal codec load/dump', () => {
  const shared = str('shared')
  const samples: Record<string, MNode> = {
    primitives: arr(null, true, false, 0, 1, 122, 123, 300, -1, -124, -300, 70000),
    'strings and symbols': arr(str('añb'), bin('raw'), sym('a'), sym('a'), sym('b')),
    'links to shared objects': arr(shared, shared),
    'hash with default': hash([[sym('k'), 1], [str('s'), arr(1)]], 0),
    'hash without default': hash([[1, 2]]),
    'objects with ivars': obj('Thing', { '@a': 1, '@b': str('x') }),
    bignums: arr(bignum('+', [1, 0, 2, 0]), bignum('-', [1, 0])),
    floats: arr(float('1.5'), float('inf')),
    regexps: regexp('a+b', 3),
    'class and module refs': arr(classRef('Foo'), moduleRef('Bar')),
    'user defined data': userdef('Color', [1, 2, 3, 4]),
    'user marshal objects': usrmarshal('Table', arr(1, 2)),
    'wrapped builtins': wrapped('MyArray', arr(1)),
    structs: structOf('Point', [['x', 1], ['y', 2]]),
    'extended objects': extended('Mixin', obj('Thing', { '@z': true }))
  }

  it.each(Object.entries(samples))('should reproduce %s byte for byte', (_name, node) => {
    const { before, after } = roundtrip(node)
    expect(Array.from(after)).toEqual(Array.from(before))
  })

  it('should keep the Marshal version header', () => {
    const doc = load(marshal(null, [4, 8]))
    expect([doc.major, doc.minor]).toEqual([4, 8])
  })

  it('should reject a stream with an unsupported major version', () => {
    expect(() => load(marshal(null, [3, 0]))).toThrow('unsupported Marshal major version 3')
  })

  it('should reject an unknown node type with its position', () => {
    expect(() => load(marshal(unknownType('Z')))).toThrow("unsupported node type 'Z' (0x5a) at 2")
  })

  it('should reject a symbol position that holds another type', () => {
    const broken = Uint8Array.from([4, 8, 0x6f, 0x30])
    expect(() => load(broken)).toThrow("expected symbol, got '0'")
  })

  it('should refuse to write a node of an unknown kind', () => {
    expect(() => dump({ major: 4, minor: 8, root: { k: 'mystery' } as unknown as CodecNode })).toThrow("cannot write node kind 'mystery'")
  })

  it('should read a class name symbol wrapped with an encoding ivar and write it back as a plain symbol', () => {
    const bytes = Uint8Array.from([4, 8, 0x6f, 0x49, 0x3a, 0x06, 0x41, 0x06, 0x3a, 0x06, 0x45, 0x54, 0x00])
    const doc = load(bytes)
    expect(doc.root.cls).toBe('A')
    expect(Array.from(dump(doc))).toEqual([4, 8, 0x6f, 0x3a, 0x06, 0x41, 0x00])
  })
})

describe('marshal codec node helpers', () => {
  it('should build and recognise primitives', () => {
    expect(isNil(nil())).toBe(true)
    expect(isNil(undefined)).toBe(true)
    expect(isNil(int(0))).toBe(false)
    expect(isTrue(bool(true))).toBe(true)
    expect(isTrue(bool(false))).toBe(false)
    expect(isTrue(undefined)).toBe(false)
  })

  it('should convert nodes to strings and integers only when the kind matches', () => {
    expect(asString(codecStr('hola'))).toBe('hola')
    expect(asString(int(1))).toBeNull()
    expect(asString(undefined)).toBeFalsy()
    expect(asInt(int(7))).toBe(7)
    expect(asInt(codecStr('x'))).toBeNull()
  })

  it('should read symbols and strings through symOrStr', () => {
    expect(symOrStr(symNode('abc'))).toBe('abc')
    expect(symOrStr(codecStr('xyz'))).toBe('xyz')
    expect(symOrStr(int(1))).toBeNull()
    expect(symOrStr(null)).toBeNull()
  })

  it('should get and set instance variables', () => {
    const node: CodecNode & { ivars: unknown[] } = { k: 'object', cls: 'X', ivars: [] }
    expect(ivarGet(node, '@a')).toBeUndefined()
    expect(ivarGet(undefined, '@a')).toBeUndefined()
    const integer: CodecNode = { k: 'int', v: 1 }
    expect(ivarGet(integer, '@a')).toBeUndefined()
    ivarSet(node, '@a', int(1))
    ivarSet(node, '@a', int(2))
    expect(asInt(ivarGet(node, '@a'))).toBe(2)
    expect(node.ivars).toHaveLength(1)
    const bare: CodecNode & { ivars?: unknown[] } = { k: 'object' }
    ivarSet(bare, '@b', int(3))
    expect(bare.ivars).toHaveLength(1)
  })

  it('should read hash entries by string or symbol key', () => {
    const { root } = load(marshal(hash([[str('one'), 1], [sym('two'), 2]])))
    expect(asInt(hashGet(root, 'one'))).toBe(1)
    expect(asInt(hashGet(root, 'two'))).toBe(2)
    expect(hashGet(root, 'none')).toBeUndefined()
    expect(hashGet(int(1), 'one')).toBeUndefined()
  })

  it('should set or append string keys in hashes', () => {
    const { root } = load(marshal(hash([[str('one'), 1]])))
    hashSetString(root, 'one', int(10))
    hashSetString(root, 'two', int(20))
    expect(asInt(hashGet(root, 'one'))).toBe(10)
    expect(asInt(hashGet(root, 'two'))).toBe(20)
    expect(root.pairs).toHaveLength(2)
  })

  it('should replace only existing keys with hashSetKey', () => {
    const { root } = load(marshal(hash([[sym('a'), 1], [str('b'), 2]])))
    expect(hashSetKey(root, 'a', int(5))).toBe(true)
    expect(hashSetKey(root, 'b', int(6))).toBe(true)
    expect(hashSetKey(root, 'c', int(7))).toBe(false)
    expect(hashSetKey(int(1), 'a', int(1))).toBe(false)
    expect(asInt(hashGet(root, 'a'))).toBe(5)
    expect(asInt(hashGet(root, 'b'))).toBe(6)
    expect(root.pairs).toHaveLength(2)
  })

  it('should visit every reachable node once, including cycles', () => {
    const doc = load(marshal(arr(hash([[sym('k'), obj('Deep', { '@v': 1 })]], 9), wrapped('W', arr(usrmarshal('U', 3))))))
    const items = doc.root.items
    if (!Array.isArray(items)) throw new Error('expected an array root')
    items.push(doc.root)
    const kinds: string[] = []
    eachObject(doc, (n: { k: string }) => kinds.push(n.k))
    expect(kinds).toEqual(expect.arrayContaining(['array', 'hash', 'object', 'wrapped', 'usrmarshal', 'int']))
    expect(kinds.filter(k => k === 'array')).toHaveLength(2)
  })

  it('should index every symbol of a document by name', () => {
    const doc = load(marshal(arr(obj('A', { '@x': hash([[sym('k'), wrapped('W', usrmarshal('U', sym('deep')))]], sym('dflt')) }))))
    const table = buildSymTable(doc)
    expect([...table.keys()].sort()).toEqual(['@x', 'deep', 'dflt', 'k'])
    expect(table.get('k')?.name).toBe('k')
  })
})

describe('collectPokemon', () => {
  const mon = (species: string) => obj('Pokemon', { '@species': sym(species) })
  const box = (name: MNode, list: MNode[]) => obj('PokemonBox', { '@name': name, '@pokemon': arr(...list) })

  it('should list party and box Pokémon with their location', () => {
    const root = obj('Save', {
      '@party': arr(mon('PIKACHU')),
      '@storage': obj('PokemonStorage', {
        '@boxes': arr(box(str('Caja X'), [null, mon('EEVEE')]), box(null, [mon('MEW')]), obj('Other'), 5)
      }),
      '@bag': hash([[sym('k'), mon('LOST')]]),
      '@hof': arr(mon('VICTREEBEL'))
    })
    const found = collectPokemon(load(marshal(root)))
    expect(found.map((f: { inParty: boolean; boxName: string | null; slot: number | null }) => [f.inParty, f.boxName, f.slot])).toEqual([
      [true, null, null],
      [false, 'Caja X', 1],
      [false, 'Caja 2', 0]
    ])
  })

  it('should skip boxes without a Pokémon array and walk wrappers and user data', () => {
    const root = arr(
      obj('PokemonStorage', { '@boxes': arr(obj('PokemonBox', { '@name': str('n'), '@pokemon': null })) }),
      obj('PokemonStorage', { '@boxes': 3 }),
      hash([[sym('k'), obj('Wrap', { '@party': arr(mon('PIKACHU')) })]]),
      wrapped('W', obj('Holder', { '@party': arr(mon('ABRA')) })),
      usrmarshal('U', obj('Holder2', { '@party': arr(mon('KADABRA')) })),
      userdef('D', [1]),
      float('1.0'),
      sym('s'),
      1
    )
    const species = collectPokemon(load(marshal(root))).map(f => symOrStr(ivarGet(f.node, '@species')))
    expect(species).toEqual(['PIKACHU', 'ABRA', 'KADABRA'])
  })

  it('should not report the same Pokémon twice', () => {
    const shared = mon('MEW')
    const root = arr(obj('PokemonStorage', { '@boxes': arr(box(str('a'), [shared, shared])) }))
    expect(collectPokemon(load(marshal(root)))).toHaveLength(1)
  })
})

describe('structuralDiff', () => {
  const diff = (a: MNode, b: MNode, allow = false) => structuralDiff(load(marshal(a)).root, load(marshal(b)).root, allow)

  it('should report nothing for identical documents', () => {
    const doc = arr(1, str('a'), hash([[sym('k'), 2]], 0), obj('O', { '@x': 1 }), usrmarshal('U', 1), wrapped('W', 2),
      structOf('S', [['a', 1]]), bignum('+', [1, 0]), float('1.0'), userdef('D', [1]), classRef('C'), true, null)
    expect(diff(doc, doc)).toEqual([])
  })

  it.each<[string, MNode, MNode, string]>([
    ['primitives', true, false, '$'],
    ['integers', 1, 2, '$'],
    ['symbols', sym('a'), sym('b'), '$'],
    ['strings', str('a'), str('b'), '$'],
    ['floats', float('1.0'), float('2.0'), '$'],
    ['bignums', bignum('+', [1, 0]), bignum('+', [2, 0]), '$'],
    ['user data', userdef('D', [1]), userdef('D', [2]), '$'],
    ['array items', arr(1, 2), arr(1, 3), '$[1]'],
    ['array length', arr(1), arr(1, 2), '$<len>'],
    ['hash length', hash([[1, 1]]), hash([]), '$<hlen>'],
    ['hash values', hash([[sym('k'), 1]]), hash([[sym('k'), 2]]), '${v0}'],
    ['hash defaults', hash([], 1), hash([], 2), '${def}'],
    ['object classes', obj('A'), obj('B'), '$<cls>'],
    ['object ivar counts', obj('A', { '@a': 1 }), obj('A'), '$<ivc>'],
    ['object ivar names', obj('A', { '@a': 1 }), obj('A', { '@b': 1 }), '$.@a<key>'],
    ['object ivar values', obj('A', { '@a': 1 }), obj('A', { '@a': 2 }), '$.@a'],
    ['user marshal data', usrmarshal('U', 1), usrmarshal('U', 2), '$<U>'],
    ['wrapped data', wrapped('W', 1), wrapped('W', 2), '$<C>'],
    ['struct shape', structOf('S', [['a', 1]]), structOf('T', [['a', 1]]), '$<struct>'],
    ['struct values', structOf('S', [['a', 1]]), structOf('S', [['a', 2]]), '$<s0>']
  ])('should detect a difference in %s', (_name, a, b, path) => {
    expect(diff(a, b)).toContain(path)
  })

  it('should detect a change of node kind', () => {
    expect(diff(1, str('x'))).toEqual(['$<kind int!=str>'])
  })

  it('should detect a missing default on one side', () => {
    expect(diff(hash([[1, 1]]), hash([[1, 1]], 5))).toEqual(['${def}<kind prim!=int>'])
  })

  it('should ignore edits to whitelisted Pokémon ivars only when mutations are allowed', () => {
    const base = obj('Pokemon', { '@species': sym('MEW'), '@ev': arr(0), '@level': 5 })
    const edited = obj('Pokemon', { '@species': sym('MEW'), '@ev': arr(252), '@level': 5 })
    const leveled = obj('Pokemon', { '@species': sym('MEW'), '@ev': arr(0), '@level': 6 })
    expect(diff(base, edited, true)).toEqual([])
    expect(diff(base, edited, false)).toEqual(['$.@ev[0]'])
    expect(diff(base, leveled, true)).toEqual(['$.@level'])
  })

  it('should stop reporting once more than one hundred differences were found', () => {
    const many = (n: number) => arr(...Array.from({ length: 150 }, () => n))
    expect(diff(many(1), many(2)).length).toBeLessThanOrEqual(101)
  })

  it('should walk a shared node only once per counterpart', () => {
    const shared = arr(1)
    expect(diff(arr(shared, shared), arr(arr(1), arr(1)))).toEqual([])
  })

  it('should report a shared node compared against a different counterpart', () => {
    const shared = arr(1)
    expect(diff(arr(shared, shared), arr(arr(1), arr(2)))).toEqual(['$[1][0]'])
  })
})
