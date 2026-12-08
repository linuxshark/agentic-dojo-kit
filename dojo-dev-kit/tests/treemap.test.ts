import { expect, test } from 'claude-code/testing'

import { squarify, ubicar } from '../hooks/treemap'
import type { Rect } from '../hooks/treemap'

const dentro = (r: Rect, c: Rect) => r.x >= c.x && r.y >= c.y && r.x + r.w <= c.x + c.w && r.y + r.h <= c.y + c.h
const solapan = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

test('squarify: cubre la caja sin solapes y respeta el orden', () => {
  const caja = { x: 0, y: 0, w: 60, h: 40 }
  const rects = squarify([6, 6, 4, 3, 2, 2, 1], caja)
  expect(rects.length).toBe(7)
  expect(rects.reduce((s, r) => s + r.w * r.h, 0)).toBe(2400)
  for (const r of rects) expect(dentro(r, caja)).toBe(true)
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) expect(solapan(rects[i]!, rects[j]!)).toBe(false)
  expect(rects[0]!.w * rects[0]!.h).toBeGreaterThan(rects[6]!.w * rects[6]!.h)
})

test('squarify: un solo peso es la caja entera', () => {
  expect(squarify([5], { x: 2, y: 4, w: 10, h: 8 })).toEqual([{ x: 2, y: 4, w: 10, h: 8 }])
})

test('ubicar: con marco, los archivos quedan 1 celda dentro del grupo', () => {
  const caja = { x: 0, y: 0, w: 120, h: 56 }
  const u = ubicar(
    [
      { ruta: 'src/carrito/a.ts', peso: 40 },
      { ruta: 'src/carrito/b.ts', peso: 20 },
      { ruta: 'src/carrito/c.ts', peso: 10 },
      { ruta: 'src/pagos/d.ts', peso: 30 },
    ],
    caja,
  )
  expect(u.grupos.map((g) => g.nombre).sort()).toEqual(['carrito', 'pagos'])
  for (const g of u.grupos) {
    expect(g.rect.y % 4).toBe(0)
    expect(g.rect.x % 2).toBe(0)
    expect(g.marco).toBe(true)
  }
  for (const a of u.archivos) {
    const g = u.grupos.find((x) => x.nombre === a.ruta.split('/').at(-2))!
    expect(a.rect.x).toBeGreaterThanOrEqual(g.rect.x + 2)
    expect(a.rect.y).toBeGreaterThanOrEqual(g.rect.y + 4)
    expect(a.rect.x + a.rect.w).toBeLessThanOrEqual(g.rect.x + g.rect.w - 2)
    expect(a.rect.y + a.rect.h).toBeLessThanOrEqual(g.rect.y + g.rect.h - 4)
  }
})

test('ubicar: grupo menor que el umbral no lleva marco y deja la fila de nombre', () => {
  const u = ubicar([{ ruta: 'src/a.ts', peso: 1 }], { x: 0, y: 0, w: 6, h: 8 })
  expect(u.grupos[0]!.marco).toBe(false)
  expect(u.archivos[0]!.rect.y).toBeGreaterThanOrEqual(4)
})

test('ubicar: grupo justo en el umbral lleva marco y cuerpo no negativo', () => {
  const u = ubicar([{ ruta: 'src/a.ts', peso: 1 }], { x: 0, y: 0, w: 8, h: 12 })
  expect(u.grupos[0]!.marco).toBe(true)
  expect(u.archivos[0]!.rect.w).toBeGreaterThanOrEqual(0)
  expect(u.archivos[0]!.rect.h).toBeGreaterThanOrEqual(0)
})

test('ubicar: nombres repetidos de carpeta se distinguen con su padre', () => {
  const u = ubicar(
    [
      { ruta: 'web/ui/a.ts', peso: 1 },
      { ruta: 'api/ui/b.ts', peso: 1 },
    ],
    { x: 0, y: 0, w: 80, h: 40 },
  )
  expect(u.grupos.map((g) => g.nombre).sort()).toEqual(['api/ui', 'web/ui'])
})

test('ubicar: más carpetas que maxGrupos se pliegan hasta caber', () => {
  const archivos = Array.from({ length: 20 }, (_, i) => ({ ruta: `src/m${i}/x/f.ts`, peso: i + 1 }))
  const u = ubicar(archivos, { x: 0, y: 0, w: 120, h: 56 }, 8)
  expect(u.grupos.length).toBeLessThanOrEqual(8)
  expect(u.archivos.length).toBe(20)
})
