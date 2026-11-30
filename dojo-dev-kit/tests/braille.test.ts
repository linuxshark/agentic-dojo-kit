import { expect, test } from 'claude-code/testing'

import { DEFECTO, Lienzo, aBase64 } from '../hooks/braille'

const PAPEL = 0x222222

test('punto: enciende el bit braille de su celda y el último color manda', () => {
  const l = new Lienzo(2, 1, PAPEL)
  l.punto(0, 0, 0x111111)
  expect(l.celdas()[0]).toBe(0x2801)
  l.punto(1, 3, 0x333333)
  expect(l.celdas()[0]).toBe(0x2801 | 0x80)
  expect(l.celdas()[1]).toBe(0x333333)
})

test('celda vacía: espacio con color por defecto sobre el papel', () => {
  const c = new Lienzo(1, 1, PAPEL).celdas()
  expect([...c]).toEqual([0x20, DEFECTO, PAPEL])
})

test('punto fuera de rango se ignora', () => {
  const l = new Lienzo(1, 1, PAPEL)
  l.punto(2, 0, 1)
  l.punto(0, 4, 1)
  l.punto(-1, 0, 1)
  expect(l.celdas()[0]).toBe(0x20)
})

test('texto gana sobre los puntos y reemplaza lo que no es de ancho 1', () => {
  const l = new Lienzo(6, 1, PAPEL)
  l.punto(0, 0, 1)
  l.texto(0, 0, 'qa-t1', 0x111111, 0xd97757)
  const c = l.celdas()
  expect([0, 1, 2, 3, 4].map((i) => String.fromCharCode(c[3 * i]!))).toEqual(['q', 'a', '-', 't', '1'])
  expect(c[2]).toBe(0xd97757)
  l.texto(5, 0, '界', 1)
  expect(c.length).toBe(18)
  expect(l.celdas()[15]).toBe(0xb7)
})

test('aBase64: columnas × filas × 12 bytes', () => {
  const l = new Lienzo(3, 2, PAPEL)
  expect(atob(aBase64(l.celdas())).length).toBe(3 * 2 * 12)
})
