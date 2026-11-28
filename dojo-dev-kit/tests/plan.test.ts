import { expect, test } from 'claude-code/testing'

import { rutaDelPlan } from '../hooks/encendido'
import { avance, leerPlan } from '../hooks/plan'

// Plan de ejemplo rellenado con la plantilla de plan.
const PLAN = `# Práctica por origen · Plan

Spec: \`./spec.md\` · Decisiones: las del spec
Dominios: pedidos, pagos · Equipo: backend, frontend
Migraciones: ninguna
Rama: \`feature/pedidos\` desde \`dev\`.

> \`Dominios\` decide qué pruebas corren durante el desarrollo.

## Task 1 — Feed agrupado [backend]

- **Archivos:** crear \`backend/src/practiceFeed.ts\`

## Task 2 — Mensajes de correo [backend]

Dominios: correo

- **Archivos:** modificar \`backend/src/mediaRoutes.ts\`

### Task 3 — Vista [frontend]

- **Hecho cuando:** pasa.

## Task N — Cierre [lead]
`

const modelo = (tasks: Record<string, { n?: number; estado: 'pending' | 'in_progress' | 'completed' }>) => ({ tasks })

test('el encabezado se corta en «·»', () => {
  expect(leerPlan(PLAN).dominios).toEqual(['pedidos', 'pagos'])
})

test('una task con Dominios propia los usa; sin línea hereda; ### también cuenta', () => {
  const { tasks } = leerPlan(PLAN)
  expect(tasks[2]?.dominios).toEqual(['correo'])
  expect(tasks[1]?.dominios).toEqual(['pedidos', 'pagos'])
  expect(tasks[3]?.dominios).toEqual(['pedidos', 'pagos'])
  expect(tasks[1]?.titulo).toBe('Feed agrupado [backend]')
  expect(Object.keys(tasks)).toEqual(['1', '2', '3'])
})

test('plan sin Dominios y tasks sin T<N>: solo «sin dominio»', () => {
  const plan = leerPlan('# Plan\n\nsin encabezado\n')
  expect(plan.dominios).toEqual([])
  const m = modelo({ a: { estado: 'in_progress' }, b: { estado: 'pending' } })
  expect(avance(plan, m)).toEqual([
    {
      dominio: 'sin dominio',
      hechas: 0,
      total: 2,
      tasks: [
        { etiqueta: 'a', estado: 'in_progress' },
        { etiqueta: 'b', estado: 'pending' },
      ],
    },
  ])
})

test('avance cuenta tasks completed por dominio y manda las ajenas al plan a «sin dominio»', () => {
  const m = modelo({
    a: { n: 1, estado: 'completed' },
    b: { n: 2, estado: 'in_progress' },
    c: { n: 9, estado: 'completed' },
  })
  expect(avance(leerPlan(PLAN), m)).toEqual([
    {
      dominio: 'pedidos',
      hechas: 1,
      total: 2,
      tasks: [
        { etiqueta: 'T1', estado: 'completed' },
        { etiqueta: 'T3', estado: 'pending' },
      ],
    },
    {
      dominio: 'pagos',
      hechas: 1,
      total: 2,
      tasks: [
        { etiqueta: 'T1', estado: 'completed' },
        { etiqueta: 'T3', estado: 'pending' },
      ],
    },
    { dominio: 'correo', hechas: 0, total: 1, tasks: [{ etiqueta: 'T2', estado: 'in_progress' }] },
    { dominio: 'sin dominio', hechas: 1, total: 1, tasks: [{ etiqueta: 'c', estado: 'completed' }] },
  ])
})

test('plan con tasks pero sin encabezado Dominios no lanza y marca sin dominio', () => {
  const plan = leerPlan('## Task 1 — algo\n')
  const m = modelo({ a: { n: 1, estado: 'completed' } })
  expect(avance(plan, m)).toEqual([
    { dominio: 'sin dominio', hechas: 1, total: 1, tasks: [{ etiqueta: 'T1', estado: 'completed' }] },
  ])
})

test('una task del plan sin dominios aparece en «sin dominio» aunque el modelo aún no la tenga', () => {
  const plan = leerPlan('## Task 1 — algo\n\n## Task 2 — otra\n')
  const m = modelo({ a: { n: 1, estado: 'completed' } })
  expect(avance(plan, m)).toEqual([
    {
      dominio: 'sin dominio',
      hechas: 1,
      total: 2,
      tasks: [
        { etiqueta: 'T1', estado: 'completed' },
        { etiqueta: 'T2', estado: 'pending' },
      ],
    },
  ])
})

test('una task del plan con dominios y una ajena a él: la ajena va a «sin dominio» y no se cuenta dos veces', () => {
  const plan = leerPlan('Dominios: a\n## Task 1 — x\n')
  const m = modelo({ x: { n: 1, estado: 'pending' }, y: { estado: 'pending' } })
  const filas = avance(plan, m)
  expect(filas.map((f) => [f.dominio, f.total])).toEqual([
    ['a', 1],
    ['sin dominio', 1],
  ])
})

test('rutaDelPlan saca la ruta *.md del prompt', () => {
  expect(rutaDelPlan('implementa docs/panel/plan.md con el mod')).toBe('docs/panel/plan.md')
  expect(rutaDelPlan('implementa `docs/x/plan.md`, con el mod')).toBe('docs/x/plan.md')
  expect(rutaDelPlan('sin ruta con el mod')).toBeUndefined()
})

test('rutaDelPlan con varios .md prefiere el que tiene «plan» en el nombre; si no, el último', () => {
  expect(rutaDelPlan('implementa docs/gear/spec.md y docs/gear/plan.md con el mod')).toBe('docs/gear/plan.md')
  expect(rutaDelPlan('implementa docs/gear/plan.md y docs/gear/spec.md con el mod')).toBe('docs/gear/plan.md')
  expect(rutaDelPlan('lee docs/a/uno.md y docs/a/dos.md con el mod')).toBe('docs/a/dos.md')
  expect(rutaDelPlan('docs/plan/spec.md y docs/x/otro.md')).toBe('docs/x/otro.md')
})

test('rutaDelPlan quita @ y ./ y normaliza contra el cwd como estado.mjs', () => {
  expect(rutaDelPlan('implementa @docs/x/plan.md con el mod')).toBe('docs/x/plan.md')
  expect(rutaDelPlan('implementa ./docs/x/plan.md con el mod')).toBe('docs/x/plan.md')
  expect(rutaDelPlan('implementa @./docs/x/../y/plan.md', '/p')).toBe('docs/y/plan.md')
  expect(rutaDelPlan('implementa /p/docs/x/plan.md', '/p')).toBe('docs/x/plan.md')
  expect(rutaDelPlan('implementa /p/docs/x/plan.md', '/p/')).toBe('docs/x/plan.md')
  expect(rutaDelPlan('implementa /otro/plan.md', '/p')).toBe('../otro/plan.md')
})
