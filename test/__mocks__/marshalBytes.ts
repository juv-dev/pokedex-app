export type MNode =
  | null
  | boolean
  | number
  | MSym
  | MStr
  | MArray
  | MHash
  | MObject
  | MRaw

export interface MSym { t: 'sym'; name: string }
export interface MStr { t: 'str'; text: string; utf8: boolean }
export interface MArray { t: 'array'; items: MNode[] }
export interface MHash { t: 'hash'; pairs: [MNode, MNode][]; fallback?: MNode }
export interface MObject { t: 'object'; cls: string; ivars: [string, MNode][] }
export interface MRaw {
  t: 'bignum' | 'float' | 'regexp' | 'classmod' | 'userdef' | 'usrmarshal' | 'wrapped' | 'struct' | 'extended' | 'unknown'
  cls?: string
  text?: string
  bytes?: number[]
  node?: MNode
  mod?: string
  sign?: string
  kind?: string
  options?: number
  pairs?: [string, MNode][]
  type?: string
}

export const sym = (name: string): MSym => ({ t: 'sym', name })
export const str = (text: string): MStr => ({ t: 'str', text, utf8: true })
export const bin = (text: string): MStr => ({ t: 'str', text, utf8: false })
export const arr = (...items: MNode[]): MArray => ({ t: 'array', items })
export const hash = (pairs: [MNode, MNode][], fallback?: MNode): MHash => ({ t: 'hash', pairs, fallback })
export const obj = (cls: string, ivars: Record<string, MNode> = {}): MObject => ({ t: 'object', cls, ivars: Object.entries(ivars) })
export const bignum = (sign: '+' | '-', bytes: number[]): MRaw => ({ t: 'bignum', sign, bytes })
export const float = (text: string): MRaw => ({ t: 'float', text })
export const regexp = (text: string, options = 0): MRaw => ({ t: 'regexp', text, options })
export const classRef = (name: string): MRaw => ({ t: 'classmod', type: 'c', text: name })
export const moduleRef = (name: string): MRaw => ({ t: 'classmod', type: 'm', text: name })
export const userdef = (cls: string, bytes: number[]): MRaw => ({ t: 'userdef', cls, bytes })
export const usrmarshal = (cls: string, node: MNode): MRaw => ({ t: 'usrmarshal', cls, node })
export const wrapped = (cls: string, node: MNode): MRaw => ({ t: 'wrapped', cls, node })
export const structOf = (cls: string, pairs: [string, MNode][]): MRaw => ({ t: 'struct', cls, pairs })
export const extended = (mod: string, node: MNode): MRaw => ({ t: 'extended', mod, node })
export const unknownType = (kind: string): MRaw => ({ t: 'unknown', kind })

export function encodeLong(n: number): number[] {
  if (n === 0) return [0]
  if (n > 0 && n < 123) return [n + 5]
  if (n < 0 && n > -124) return [(n - 5) & 0xff]
  const bytes: number[] = []
  let x = n
  for (let i = 1; i <= 4; i++) {
    bytes.push(x & 0xff)
    x >>= 8
    if (x === 0) return [i, ...bytes]
    if (x === -1) return [(-i) & 0xff, ...bytes]
  }
  return bytes
}

const encoder = new TextEncoder()
const code = (c: string): number => c.charCodeAt(0)

export function marshal(root: MNode, version: [number, number] = [4, 8]): Uint8Array {
  const out: number[] = [...version]
  const symbols = new Map<string, number>()
  const objects = new Map<object, number>()
  let nextObject = 0

  const register = (node: object): void => { objects.set(node, nextObject++) }
  const raw = (bytes: ArrayLike<number>): void => { for (let i = 0; i < bytes.length; i++) out.push(bytes[i]) }
  const text = (s: string): void => { const b = encoder.encode(s); out.push(...encodeLong(b.length)); raw(b) }

  function writeSymbol(name: string): void {
    const seen = symbols.get(name)
    if (seen !== undefined) { out.push(code(';'), ...encodeLong(seen)); return }
    symbols.set(name, symbols.size)
    out.push(code(':'))
    text(name)
  }

  function write(node: MNode): void {
    if (node === null) { out.push(code('0')); return }
    if (node === true) { out.push(code('T')); return }
    if (node === false) { out.push(code('F')); return }
    if (typeof node === 'number') { out.push(code('i'), ...encodeLong(node)); return }
    if (node.t === 'sym') { writeSymbol(node.name); return }

    const known = objects.get(node)
    if (known !== undefined) { out.push(code('@'), ...encodeLong(known)); return }

    switch (node.t) {
      case 'str': {
        if (node.utf8) out.push(code('I'))
        register(node)
        out.push(code('"'))
        text(node.text)
        if (node.utf8) { out.push(...encodeLong(1)); writeSymbol('E'); write(true) }
        return
      }
      case 'array':
        register(node)
        out.push(code('['), ...encodeLong(node.items.length))
        node.items.forEach(write)
        return
      case 'hash':
        register(node)
        out.push(code(node.fallback === undefined ? '{' : '}'), ...encodeLong(node.pairs.length))
        for (const [k, v] of node.pairs) { write(k); write(v) }
        if (node.fallback !== undefined) write(node.fallback)
        return
      case 'object':
        register(node)
        out.push(code('o'))
        writeSymbol(node.cls)
        out.push(...encodeLong(node.ivars.length))
        for (const [k, v] of node.ivars) { writeSymbol(k); write(v) }
        return
      case 'bignum':
        register(node)
        out.push(code('l'), code(node.sign ?? '+'), ...encodeLong((node.bytes?.length ?? 0) / 2))
        raw(node.bytes ?? [])
        return
      case 'float':
        register(node)
        out.push(code('f'))
        text(node.text ?? '')
        return
      case 'regexp':
        register(node)
        out.push(code('/'))
        text(node.text ?? '')
        out.push(node.options ?? 0)
        return
      case 'classmod':
        register(node)
        out.push(code(node.type ?? 'c'))
        text(node.text ?? '')
        return
      case 'userdef':
        register(node)
        out.push(code('u'))
        writeSymbol(node.cls ?? '')
        out.push(...encodeLong(node.bytes?.length ?? 0))
        raw(node.bytes ?? [])
        return
      case 'usrmarshal':
        register(node)
        out.push(code('U'))
        writeSymbol(node.cls ?? '')
        write(node.node ?? null)
        return
      case 'wrapped':
        register(node)
        out.push(code('C'))
        writeSymbol(node.cls ?? '')
        write(node.node ?? null)
        return
      case 'struct':
        register(node)
        out.push(code('S'))
        writeSymbol(node.cls ?? '')
        out.push(...encodeLong(node.pairs?.length ?? 0))
        for (const [k, v] of node.pairs ?? []) { writeSymbol(k); write(v) }
        return
      case 'extended':
        out.push(code('e'))
        writeSymbol(node.mod ?? '')
        write(node.node ?? null)
        return
      case 'unknown':
        out.push(code(node.kind ?? '?'))
        return
    }
  }

  write(root)
  return Uint8Array.from(out)
}

export function toFile(bytes: Uint8Array, name = 'save.rxdata'): File {
  return new File([bytes as BlobPart], name)
}
