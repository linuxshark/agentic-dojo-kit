import { expect, test } from 'claude-code/testing'

import { alAlcanceDelPlan, perfilDe, rutasDeGitStatus, rutasDelPlan } from '../hooks/perfil'

test('perfilDe: sangría y largo por línea, tabs como 4 espacios', () => {
  expect(perfilDe('a\n  bb\n\tc')).toEqual({ lineas: 3, filas: [[0, 1], [2, 4], [4, 5]] })
})

test('perfilDe: muestrea uniforme sobre maxFilas', () => {
  const texto = Array.from({ length: 1000 }, (_, i) => 'x'.repeat(i % 50)).join('\n')
  const p = perfilDe(texto, 120)
  expect(p.lineas).toBe(1000)
  expect(p.filas.length).toBe(120)
})

test('perfilDe: tope 255 y sin salto final como línea extra', () => {
  const p = perfilDe(`${' '.repeat(300)}${'y'.repeat(300)}\n`)
  expect(p).toEqual({ lineas: 1, filas: [[255, 255]] })
})

test('rutasDelPlan: rutas entre backticks con carpeta y extensión, sin repetir', () => {
  const plan = 'edita `src/carrito/cupon.ts` y `README` y `https://x.io/a.js` y `/etc/x.conf` y `@src/pagos/pago.ts` y `src/carrito/cupon.ts`'
  expect(rutasDelPlan(plan)).toEqual(['src/carrito/cupon.ts', 'src/pagos/pago.ts'])
})

test('rutasDeGitStatus (-z): modificados, nuevos y renombres; sin borrados; nombres tal cual', () => {
  const salida = ' M src/a.ts\0?? src/b.ts\0D  src/c.ts\0R  src/e.ts\0src/d.ts\0A  src/canción con espacio.ts\0'
  expect(rutasDeGitStatus(salida)).toEqual(['src/a.ts', 'src/b.ts', 'src/e.ts', 'src/canción con espacio.ts'])
})

test('rutasDeGitStatus: relativas a la raíz de la sesión con el prefijo de git; lo de fuera se descarta', () => {
  const salida = ' M app/src/a.ts\0?? otro/x.ts\0R  app/src/e.ts\0app/src/d.ts\0'
  expect(rutasDeGitStatus(salida, 'app/')).toEqual(['src/a.ts', 'src/e.ts'])
})

test('alAlcanceDelPlan: solo lo que el plan nombra o comparte carpeta con lo que nombra', () => {
  const delPlan = ['src/carrito/cupon.ts', 'docs/carrito/plan.md']
  const git = ['src/carrito/cupon.ts', 'src/carrito/nuevo.ts', 'src/pagos/x.ts', 'notas.txt', 'docs/carrito/ledger.md']
  expect(alAlcanceDelPlan(git, delPlan)).toEqual(['src/carrito/cupon.ts', 'src/carrito/nuevo.ts', 'docs/carrito/ledger.md'])
  expect(alAlcanceDelPlan(git, [])).toEqual([])
})
