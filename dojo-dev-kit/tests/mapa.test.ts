import { expect, test } from 'claude-code/testing'

import { DEFECTO, Lienzo } from '../hooks/braille'
import { MAX_ARCHIVOS, OSCURA, contorno, cuadro, hayMovimiento, porLeer, seleccion } from '../hooks/mapa'
import type { EntradaCuadro } from '../hooks/mapa'
import { modeloVacio } from '../hooks/modelo'
import type { Modelo } from '../hooks/modelo'
import { perfilDe } from '../hooks/perfil'

const AHORA = 1_000_000
const PERFIL = perfilDe(Array.from({ length: 10 }, (_, i) => `${'  '.repeat(i % 3)}const x${i} = ${i}`).join('\n'))

function celdas(b64: string): Uint32Array {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Uint32Array(bytes.buffer)
}

const esBraille = (cp: number) => cp >= 0x2801 && cp <= 0x28ff

function entrada(f: (m: Modelo) => void = () => {}, extra: Partial<EntradaCuadro> = {}): EntradaCuadro {
  const m = modeloVacio()
  f(m)
  return {
    columnas: 40,
    filas: 12,
    paleta: OSCURA,
    movimiento: true,
    archivos: ['src/carrito/cupon.ts'],
    perfiles: { 'src/carrito/cupon.ts': PERFIL },
    modelo: m,
    hechos: [],
    ...extra,
  }
}

function colores(e: EntradaCuadro, ahora = AHORA): { fg: Set<number>; bg: Set<number>; texto: string } {
  const c = celdas(cuadro(e, ahora))
  const fg = new Set<number>()
  const bg = new Set<number>()
  let texto = ''
  for (let i = 0; i < c.length; i += 3) {
    if (esBraille(c[i]!)) fg.add(c[i + 1]!)
    bg.add(c[i + 2]!)
    texto += String.fromCharCode(c[i]!)
  }
  return { fg, bg, texto }
}

test('seleccion: editados y plan sin repetir; con más del tope quedan los tocados más recientes', () => {
  const m = modeloVacio()
  m.editados = ['src/a.ts', 'src/b.ts']
  expect(seleccion(m, ['src/b.ts', 'src/c.ts']).sort()).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts'])
  const g = modeloVacio()
  for (let i = 0; i < 250; i++) {
    g.editados.push(`src/f${i}.ts`)
    g.toques[`src/f${i}.ts`] = i
  }
  const s = seleccion(g, [])
  expect(s.length).toBe(MAX_ARCHIVOS)
  expect(s).toContain('src/f249.ts')
  expect(s).not.toContain('src/f0.ts')
})

test('cuadro: tamaño exacto en base64', () => {
  expect(celdas(cuadro(entrada(), AHORA)).length).toBe(40 * 12 * 3)
})

test('cuadro: editado en color editado, sin tocar en tenue, hecho en verde', () => {
  expect(colores(entrada((m) => m.editados.push('src/carrito/cupon.ts'))).fg.has(OSCURA.editado)).toBe(true)
  expect([...colores(entrada()).fg]).toEqual([OSCURA.tenue])
  expect(colores(entrada(() => {}, { hechos: ['src/carrito/cupon.ts'] })).fg.has(OSCURA.hecho)).toBe(true)
})

test('cuadro: el nombre de la carpeta va en el mapa', () => {
  expect(colores(entrada()).texto).toContain('carrito')
})

test('cuadro: la carpeta lleva marco con esquinas y su nombre arriba', () => {
  const { texto } = colores(entrada())
  for (const esquina of ['╭', '╮', '╰', '╯']) expect(texto).toContain(esquina)
  expect(texto).toContain('╭─ carrito ─')
})

test('cuadro: nombre largo se trunca dentro del marco', () => {
  const ruta = 'src/una-carpeta-de-nombre-larguisimo-de-verdad/x.ts'
  const { texto } = colores(entrada(() => {}, { columnas: 14, archivos: [ruta], perfiles: { [ruta]: PERFIL } }))
  const fila0 = texto.slice(0, 14)
  expect(fila0.endsWith('╮')).toBe(true)
  expect(fila0).toContain('…')
})

test('cuadro: marco angosto sin lugar para el nombre no se desborda', () => {
  const { texto } = colores(entrada(() => {}, { columnas: 6 }))
  expect(texto.slice(0, 6)).toBe('╭────╮')
})

test('contorno: un archivo de 1 punto de ancho o de alto deja su punto y no pinta al vecino', () => {
  // Lienzo 3×2 celdas; el rect cae en la celda (1, 1). Cualquier punto fuera de esa celda es una fuga.
  for (const r of [{ x: 2, y: 4, w: 1, h: 3 }, { x: 2, y: 4, w: 3, h: 1 }]) {
    const l = new Lienzo(3, 2, DEFECTO)
    contorno(l, r, 0xabcdef, 1)
    const c = l.celdas()
    for (let k = 0; k < 6; k++) expect(esBraille(c[3 * k]!)).toBe(k === 4)
  }
})

test('cuadro: archivo chico conserva su contorno', () => {
  const archivos = Array.from({ length: 30 }, (_, i) => `src/carrito/a${i}.ts`)
  const { fg, texto } = colores(entrada(() => {}, { columnas: 20, filas: 6, archivos, perfiles: {} }))
  expect(fg.has(OSCURA.tenue)).toBe(true)
  expect(texto).toContain('╭')
})

test('cuadro: etiqueta del agente sobre su último editado', () => {
  const e = entrada((m) => {
    m.editados.push('src/carrito/cupon.ts')
    m.agentes.a1 = { nombre: 'backend-t4', tipo: 'x', estado: 'running', ultimaActividad: AHORA, ultimoEditado: { ruta: 'src/carrito/cupon.ts', en: AHORA - 1000 } }
  })
  const { texto, bg } = colores(e)
  expect(texto).toContain(' backend-t4 ')
  expect(bg.has(OSCURA.editado)).toBe(true)
})

test('cuadro: agente terminado no lleva etiqueta', () => {
  const e = entrada((m) => {
    m.agentes.a1 = { nombre: 'backend-t4', tipo: 'x', estado: 'completed', ultimaActividad: AHORA, ultimoEditado: { ruta: 'src/carrito/cupon.ts', en: AHORA } }
  })
  expect(colores(e).texto).not.toContain('backend-t4')
})

test('cuadro: destello tras un toque reciente; sin movimiento no hay destello ni movimiento', () => {
  const tocado = (m: Modelo) => {
    m.toques['src/carrito/cupon.ts'] = AHORA - 200
  }
  const con = colores(entrada(tocado)).fg
  const sin = colores(entrada(tocado, { movimiento: false })).fg
  expect(con.size).toBeGreaterThan(sin.size)
  expect(hayMovimiento(entrada(tocado), AHORA)).toBe(true)
  expect(hayMovimiento(entrada(tocado, { movimiento: false }), AHORA)).toBe(false)
  expect(hayMovimiento(entrada(), AHORA)).toBe(false)
})

test('cuadro: archivo ilegible (null) o aún no leído se dibuja como contorno sin lanzar', () => {
  for (const perfiles of [{ 'src/carrito/cupon.ts': null }, {}] as Record<string, null>[]) {
    const c = celdas(cuadro(entrada(() => {}, { perfiles }), AHORA))
    let braille = 0
    for (let i = 0; i < c.length; i += 3) if (esBraille(c[i]!)) braille++
    expect(braille).toBeGreaterThan(0)
  }
})

test('cuadro: papel por defecto del terminal en las celdas vacías', () => {
  expect(colores(entrada()).bg.has(DEFECTO)).toBe(true)
})

test('cuadro: 200 archivos en 60×14 en menos de 50 ms', () => {
  const archivos = Array.from({ length: 200 }, (_, i) => `src/m${i % 12}/f${i}.ts`)
  const perfiles = Object.fromEntries(archivos.map((r) => [r, PERFIL]))
  const e = entrada((m) => m.editados.push(...archivos), { columnas: 60, filas: 14, archivos, perfiles })
  const t0 = Date.now()
  cuadro(e, AHORA)
  expect(Date.now() - t0).toBeLessThan(50)
})

test('porLeer: los sin leer y los tocados después de su lectura, con tope', () => {
  const archivos = ['a.ts', 'b.ts', 'c.ts']
  expect(porLeer(archivos, { b: 1, 'b.ts': 10, 'c.ts': 3 }, { 'b.ts': 5, 'c.ts': 5 })).toEqual(['a.ts', 'b.ts'])
  expect(porLeer(archivos, {}, {}, 2)).toEqual(['a.ts', 'b.ts'])
})

test('seleccion: una ruta del plan que no se pudo leer y nadie editó queda fuera', () => {
  const m = modeloVacio()
  m.editados = ['src/editado.ts']
  const perfiles = { 'src/no-existe.ts': null, 'src/editado.ts': null, 'src/existe.ts': PERFIL }
  expect(seleccion(m, ['src/no-existe.ts', 'src/existe.ts'], perfiles).sort()).toEqual(['src/editado.ts', 'src/existe.ts'])
})
