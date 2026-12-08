import { describe, expect, it } from 'vitest'
import { MarshalReader, readSaveFile, type MarshalUserObject } from '../../../src/lib/marshal'
import {
  arr, bignum, bin, classRef, encodeLong, extended, float, hash, marshal, moduleRef,
  obj, str, sym, toFile, unknownType, userdef, usrmarshal, type MNode
} from '../../__mocks__/marshalBytes'

function read(node: MNode): unknown {
  const reader = new MarshalReader(marshal(node).subarray(2))
  return reader.readObject()
}

describe('MarshalReader.readLong', () => {
  it.each([0, 1, 122, 123, 255, 256, 70000, -1, -123, -124, -256, -257, -70000])(
    'should decode the fixnum %i',
    value => {
      expect(read(value)).toBe(value)
    }
  )

  it('should round-trip every encoded length through readLong', () => {
    for (const n of [0, 5, 130, -5, -130, 1 << 20]) {
      const reader = new MarshalReader(Uint8Array.from(encodeLong(n)))
      expect(reader.readLong()).toBe(n)
    }
  })
})

describe('MarshalReader.readObject', () => {
  it('should decode nil, true and false', () => {
    expect(read(null)).toBeNull()
    expect(read(true)).toBe(true)
    expect(read(false)).toBe(false)
  })

  it('should decode symbols and resolve repeated symbols through links', () => {
    expect(read(sym('hello'))).toBe('hello')
    expect(read(arr(sym('a'), sym('b'), sym('a')))).toEqual(['a', 'b', 'a'])
  })

  it('should decode UTF-8 strings with and without an encoding wrapper', () => {
    expect(read(str('Pokémon'))).toBe('Pokémon')
    expect(read(bin('raw'))).toBe('raw')
  })

  it('should decode arrays and hashes, serialising non-string keys as JSON', () => {
    expect(read(arr(1, arr(2, 3), null))).toEqual([1, [2, 3], null])
    expect(read(hash([[sym('name'), str('Pika')], [7, true]]))).toEqual({ name: 'Pika', '7': true })
  })

  it('should consume the default value of a hash with a default', () => {
    expect(read(arr(hash([[sym('k'), 1]], 0), 9))).toEqual([{ k: 1 }, 9])
  })

  it('should decode user objects with their class and instance variables', () => {
    const result = read(obj('Pokemon', { '@level': 50, '@name': str('Ash') })) as MarshalUserObject
    expect(result.__class).toBe('Pokemon')
    expect(result.__ivars).toEqual({ '@level': 50, '@name': 'Ash' })
  })

  it('should resolve object links to the same instance', () => {
    const shared = obj('Shared', { '@x': 1 })
    const result = read(arr(shared, shared)) as unknown[]
    expect(result[0]).toBe(result[1])
  })

  it('should decode user-defined data describing only its class and length', () => {
    expect(read(userdef('Color', [1, 2, 3]))).toEqual({ __userdef: 'Color', __byteLength: 3 })
  })

  it('should decode user marshal objects keeping the inner data', () => {
    expect(read(usrmarshal('Table', arr(1, 2)))).toEqual({ __usrmarshal: 'Table', __data: [1, 2] })
  })

  it('should decode positive and negative bignums', () => {
    expect(read(bignum('+', [0x00, 0x01]))).toBe(256n)
    expect(read(bignum('-', [0x00, 0x01]))).toBe(-256n)
  })

  it('should decode floats from their textual form', () => {
    expect(read(float('3.5'))).toBe(3.5)
  })

  it('should decode class and module references by name', () => {
    expect(read(classRef('Pokemon'))).toEqual({ __classOrModuleName: 'Pokemon' })
    expect(read(moduleRef('Comparable'))).toEqual({ __classOrModuleName: 'Comparable' })
  })

  it('should skip the extending module of an extended object', () => {
    expect(read(extended('Mixin', arr(1)))).toEqual([1])
  })

  it('should reject unsupported type markers with their position', () => {
    expect(() => read(unknownType('Z'))).toThrow("Tipo de Marshal desconocido 'Z' en posición 0")
  })
})

describe('readSaveFile', () => {
  const pokemon = (species: string) => obj('Pokemon', { '@species': sym(species) })

  it('should find the party and the box Pokémon inside a real Marshal stream', async () => {
    const root = obj('Player', {
      '@party': arr(pokemon('PIKACHU')),
      '@storage': obj('PokemonStorage', {
        '@boxes': arr(obj('PokemonBox', { '@name': str('Caja Uno'), '@pokemon': arr(null, pokemon('EEVEE')) }))
      })
    })
    const found = await readSaveFile(toFile(marshal(root)))
    expect(found.map(f => [f.inParty, f.boxName, f.boxSlot])).toEqual([
      [true, null, null],
      [false, 'Caja Uno', 1]
    ])
  })

  it('should reject a file whose Marshal major version is not 4', async () => {
    await expect(readSaveFile(toFile(marshal(null, [3, 0])))).rejects.toThrow('Formato Marshal no reconocido')
  })
})
