import { expect, test } from 'claude-code/testing'

import { modeloVacio } from '../hooks/modelo'
import { anchoColumna, dimensionesMapa } from '../hooks/vista'
import { leerPlan } from '../hooks/plan'
import type { Modelo } from '../hooks/modelo'

const PANE = {
  plugin: 'dojo-dev-kit',
  component: 'Pane',
  requestId: 'dojo-dev-kit',
  props: {
    title: 'Paquete',
    isFocused: false,
    bodyColumns: 80,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const SUPERFICIES = ['terminal', 'desktop'] as const
const PLAN = '/p/docs/carrito/plan.md'
const FORMA: Record<string, string> = {
  activo: 'activo-1',
  modelo: 'modelo-3',
  estado: 'estado-1',
  plan: 'plan-1',
  leido: 'leido-1',
  huella: 'huella-1',
  perfiles: 'perfiles-1',
  apariencia: 'apariencia-1',
  delPlan: 'delplan-1',
}

// El plan: diez tasks del dominio pagos.
const TEXTO_PLAN = [
  '# Plan',
  'Dominios: pagos',
  ...Array.from({ length: 10 }, (_, i) => `## Task ${i + 1} — tarea ${i + 1}\n`),
].join('\n')

const LEIDO = leerPlan(TEXTO_PLAN)
const lecturas: string[] = []

// Nada hay debajo del mod: los atoms (incluido el plan ya leído) se siembran con `state.get`;
// el dibujo no hace E/S, así que cualquier `fs.read` queda anotado.
function motor(on: any, semilla: Record<string, unknown>) {
  lecturas.length = 0
  on('state.get', async (_: unknown, e: any, next: any) => {
    if (e.key in semilla) {
      return { value: { value: { shape: FORMA[e.key], value: semilla[e.key] }, version: 1 }, version: 1 }
    }

    return next(e)
  })
  on('fs.read', (_: unknown, e: any) => {
    lecturas.push(e.path)

    return { deny: 'ENOENT' }
  })
}

function modeloCon(f: (m: Modelo) => void): Modelo {
  const m = modeloVacio()
  f(m)

  return m
}

for (const surface of SUPERFICIES) {
  test(`${surface}: permiso pendiente de backend → banda «Te necesitan»`, async ($, on) => {
    const modelo = modeloCon((m) => {
      m.agentes.a1 = { nombre: 'backend', tipo: 'Backend', estado: 'running', ultimaActividad: Date.now() }
      m.permisos.t1 = { agenteId: 'a1', tool: 'Bash', desde: Date.now() }
    })
    motor(on, { activo: true, modelo, plan: PLAN, leido: LEIDO })

    const ui = await $.ui.mount({ ...PANE, surface })
    const banda = await ui.find({ type: 'Text', text: /Te necesitan/ })
    expect(banda?.text).toContain('backend')
    expect((await ui.find({ type: 'Text', text: /Paquete: carrito/ }))?.text).toContain('fase:')
    await ui.unmount()
  })

  test(`${surface}: riel de fases unidas por «─», la actual con ◉`, async ($, on) => {
    motor(on, { activo: true, plan: PLAN, leido: LEIDO })

    const ui = await $.ui.mount({ ...PANE, surface })
    const fila = await ui.find({ type: 'Text', text: /◉ Plan/ })
    expect(fila?.text).toBe(' ◉ Plan  ─ ○ Tasks ─ ○ anti-slop ─ ○ thermos ─ ○ gate ─ ○ Informe')
    await ui.unmount()
  })

  test(`${surface}: dominio de 9+ letras → separado de la barra y barras alineadas`, async ($, on) => {
    const leido = leerPlan('# Plan\nDominios: pagos, notificaciones\n## Task 1 — a\n')
    motor(on, { activo: true, plan: PLAN, leido })

    const ui = await $.ui.mount({ ...PANE, surface })
    const largo = (await ui.find({ type: 'Text', text: /^notificaciones/ }))?.text ?? ''
    const corto = (await ui.find({ type: 'Text', text: /^pagos/ }))?.text ?? ''
    expect(largo).toMatch(/^notificaciones +░/)
    expect(corto.indexOf('░')).toBe(largo.indexOf('░'))
    await ui.unmount()
  })

  test(`${surface}: estado vacío → gate y thermos «sin veredicto»`, async ($, on) => {
    motor(on, { activo: true, plan: PLAN, leido: LEIDO })

    const ui = await $.ui.mount({ ...PANE, surface })
    const fila = await ui.find({ type: 'Text', text: /Gate:/ })
    expect(fila?.text).toContain('Gate: sin veredicto')
    expect(fila?.text).toContain('thermos: sin veredicto')
    await ui.unmount()
  })

  test(`${surface}: avance pagos 7/10 → barra del dominio`, async ($, on) => {
    const modelo = modeloCon((m) => {
      for (let n = 1; n <= 10; n++)
        m.tasks[`t${n}`] = {
          id: `t${n}`,
          titulo: `T${n}`,
          n,
          estado: n <= 7 ? 'completed' : n === 8 ? 'in_progress' : 'pending',
          reaperturas: 0,
        }
    })
    motor(on, { activo: true, modelo, plan: PLAN, leido: LEIDO })

    const ui = await $.ui.mount({ ...PANE, surface })
    const fila = await ui.find({ type: 'Text', text: /^pagos/ })
    expect(fila?.text).toContain('7/10')
    expect(fila?.text).toContain('T1 ✓')
    expect(fila?.text).toContain('T8 ⟳')
    expect(fila?.text).toContain('T9 ·')
    await ui.unmount()
  })

  test(`${surface}: activo false → el dibujo pasa al motor`, async ($, on) => {
    motor(on, { activo: false, plan: PLAN, leido: LEIDO })
    on('ui.render', ($: any, e: any) => {
      const { Text } = $.ui.resolve(e)

      return <Text>engine</Text>
    })

    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
    expect(await ui.find({ type: 'Text', text: /Paquete:/ })).toBeUndefined()
    await ui.unmount()
  })

  test(`${surface}: estado ilegible → «estado ilegible» en la fila de veredictos`, async ($, on) => {
    motor(on, { activo: true, plan: PLAN, leido: LEIDO, estado: { ok: false } })

    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /estado ilegible/ }))?.text).toContain('estado ilegible')
    await ui.unmount()
  })

  test(`${surface}: plan ilegible → sin barras y un aviso`, async ($, on) => {
    motor(on, { activo: true, plan: PLAN, leido: null })

    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /no se pudo leer el plan/ }))?.text).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /7\/10/ })).toBeUndefined()
    await ui.unmount()
  })
}

test('agentes: idle se dibuja, los terminados no', async ($, on) => {
  const modelo = modeloCon((m) => {
    m.agentes.a1 = { nombre: 'qa', tipo: 'QA', estado: 'idle', ultimaActividad: Date.now() }
    m.agentes.a2 = { nombre: 'viejo', tipo: 'Backend', estado: 'completed', ultimaActividad: Date.now() }
    m.agentes.a3 = { nombre: 'roto', tipo: 'Backend', estado: 'failed', ultimaActividad: Date.now() }
    m.agentes.a4 = { nombre: 'muerto', tipo: 'Backend', estado: 'killed', ultimaActividad: Date.now() }
  })
  motor(on, { activo: true, modelo, plan: PLAN, leido: LEIDO })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Agentes/ }))?.text).toContain('1 en espera')
  expect((await ui.find({ type: 'Text', text: /^· qa/ }))?.text).toMatch(/^· qa +idle 0 min$/)
  for (const n of ['viejo', 'roto', 'muerto']) expect(await ui.find({ type: 'Text', text: new RegExp(n) })).toBeUndefined()
  await ui.unmount()
})

test('veredictos usa el plan en curso (atom), no el del archivo', async ($, on) => {
  const FIN = '2026-11-28T10:05:00Z'
  const estado = {
    ok: true,
    valor: {
      version: 1,
      plan: 'docs/viejo/plan.md',
      gate: { estado: 'verde', modo: 'plan', plan: 'docs/viejo/plan.md', inicio: FIN, fin: FIN, capas: [] },
    },
  }
  motor(on, { activo: true, plan: 'docs/nuevo/plan.md', estado })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Gate:/ }))?.text).toContain('Gate: sin veredicto')
  await ui.unmount()
})

test('reloj: apagar y volver a encender reinicia la cuenta', async ($, on) => {
  const semilla: Record<string, unknown> = { activo: true, plan: PLAN, leido: LEIDO }
  motor(on, semilla)
  const hora = async () => {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const t = (await ui.find({ type: 'Text', text: /^\d+:\d\d$/ }))?.text
    await ui.unmount()

    return t
  }

  expect(await hora()).toBe('0:00')
  await new Promise((r) => setTimeout(r, 1100))
  expect(await hora()).toBe('0:01')
  semilla.activo = false
  await $.ui.mount({ ...PANE, surface: 'desktop' }).then((ui: any) => ui.unmount())
  semilla.activo = true
  expect(await hora()).toBe('0:00')
})

test('dibujar es síncrono en E/S: no lee ningún archivo', async ($, on) => {
  motor(on, { activo: true, plan: PLAN, leido: LEIDO })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.find({ type: 'Text', text: /Paquete:/ })
  expect(lecturas).toEqual([])
  await ui.unmount()
})

test('una task del plan sin dominios sale también en las marcas de «sin dominio»', async ($, on) => {
  const leido = leerPlan('# Plan\n## Task 1 — a\n## Task 2 — b\n')
  const modelo = modeloCon((m) => {
    m.tasks.t1 = { id: 't1', titulo: 'T1', n: 1, estado: 'completed', reaperturas: 0 }
  })
  motor(on, { activo: true, modelo, plan: PLAN, leido })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const fila = await ui.find({ type: 'Text', text: /sin dominio/ })
  expect(fila?.text).toContain('1/2')
  expect(fila?.text).toContain('T1 ✓')
  expect(fila?.text).toContain('T2 ·')
  await ui.unmount()
})

const FIN = '2026-11-28T10:05:00Z'
const H = 'h'.repeat(64)
const CON_GATE = (gate: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  ok: true,
  valor: {
    version: 1,
    plan: PLAN,
    gate: { estado: 'rojo', modo: 'plan', plan: PLAN, inicio: FIN, fin: FIN, capas: [], ...gate },
    ...extra,
  },
})

test('gate corriendo: «gate: N/M · corriendo: <nombre>»', async ($, on) => {
  const estado = CON_GATE({
    estado: 'corriendo',
    fin: undefined,
    capas: [
      { id: '1', nombre: 'anti-slop', estado: 'verde' },
      { id: '2', nombre: 'unit', estado: 'verde' },
      { id: '3', nombre: 'harness', estado: 'corriendo' },
      { id: '4', nombre: 'e2e', estado: 'omitida' },
    ],
  })
  motor(on, { activo: true, plan: PLAN, leido: LEIDO, estado })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const fila = await ui.find({ type: 'Text', text: /corriendo: / })
  expect(fila?.text).toContain('gate: 3/4 · corriendo: harness')
  await ui.unmount()
})

test('gate rojo: nombra las capas rojas', async ($, on) => {
  const estado = CON_GATE({
    capas: [
      { id: '1', nombre: 'anti-slop', estado: 'verde' },
      { id: '2', nombre: 'unit', estado: 'roja' },
      { id: '3', nombre: 'harness', estado: 'roja' },
    ],
  })
  motor(on, { activo: true, plan: PLAN, leido: LEIDO, estado })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const fila = await ui.find({ type: 'Text', text: /rojas: / })
  expect(fila?.text).toContain('gate: 3/3')
  expect(fila?.text).toContain('rojas: unit, harness')
  await ui.unmount()
})

test('gate verde sin capas rojas ni corriendo: no hay fila de capas', async ($, on) => {
  const estado = CON_GATE({ estado: 'verde', capas: [{ id: '1', nombre: 'unit', estado: 'verde' }] })
  motor(on, { activo: true, plan: PLAN, leido: LEIDO, estado })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.find({ type: 'Text', text: /Gate:/ })
  expect(await ui.find({ type: 'Text', text: /gate: \d/ })).toBeUndefined()
  await ui.unmount()
})

test('la huella consultada manda en el veredicto: distinta es desactualizado, vacía es sin veredicto', async ($, on) => {
  const verde = CON_GATE(
    { estado: 'verde', huella: H },
    { thermos: { fin: FIN, criticos: 0, importantes: 0, menores: 0, huella: H } },
  )
  const semilla: Record<string, unknown> = { activo: true, plan: PLAN, leido: LEIDO, estado: verde }
  motor(on, semilla)
  const gate = async (huella: string | null) => {
    semilla.huella = huella
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const t = (await ui.find({ type: 'Text', text: /Gate:/ }))?.text
    await ui.unmount()

    return t
  }

  expect(await gate(null)).toContain('Gate: verde · thermos: ok')
  expect(await gate(H)).toContain('Gate: verde · thermos: ok')
  expect(await gate('o'.repeat(64))).toContain('Gate: desactualizado · thermos: desactualizado')
  expect(await gate('')).toContain('Gate: sin veredicto · thermos: sin veredicto')
})

test('sin TaskCreate: el avance y la fase salen de los agentes «<rol>-t<N>»', async ($, on) => {
  const modelo = modeloCon((m) => {
    m.agentes.a1 = { nombre: 'frontend-t1', tipo: 'Frontend', estado: 'idle', ultimaActividad: Date.now() }
    m.agentes.a2 = { nombre: 'qa-t1', tipo: 'QA', estado: 'idle', ultimaActividad: Date.now() }
    m.agentes.a3 = { nombre: 'frontend-t2', tipo: 'Frontend', estado: 'running', ultimaActividad: Date.now() }
  })
  motor(on, { activo: true, modelo, plan: PLAN, leido: LEIDO })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const fila = (await ui.find({ type: 'Text', text: /^pagos/ }))?.text
  // QA de T1 terminó, pero sin TaskUpdate no se sabe si aprobó: «?», no cuenta como hecha.
  expect(fila).toContain('0/10')
  expect(fila).toContain('T1 ?')
  expect(fila).toContain('T2 ⟳')
  expect((await ui.find({ type: 'Text', text: /Paquete:/ }))?.text).toContain('fase: Tasks')
  await ui.unmount()
})

test('anti-slop de otro plan no se muestra: queda «sin veredicto»', async ($, on) => {
  const estado = { ok: true, valor: { version: 1, plan: 'docs/viejo/plan.md', antiSlop: { estado: 'igual' } } }
  motor(on, { activo: true, plan: PLAN, leido: LEIDO, estado })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Gate:/ }))?.text).toContain('anti-slop: sin veredicto')
  await ui.unmount()
})

test('agentes: idle con último editado → «últ. <ruta>»', async ($, on) => {
  const modelo = modeloCon((m) => {
    m.agentes.a1 = { nombre: 'frontend-t1', tipo: 'Frontend', estado: 'idle', ultimaActividad: Date.now(), ultimoEditado: { ruta: 'src/x.ts', en: 1 } }
  })
  motor(on, { activo: true, modelo, plan: PLAN, leido: LEIDO })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^· frontend-t1/ }))?.text).toMatch(/^· frontend-t1 +últ\. src\/x\.ts$/)
  await ui.unmount()
})

test('un modelo guardado con la forma vieja (modelo-1) se ignora sin romper el dibujo', async ($, on) => {
  const viejo = { agentes: { a1: { nombre: 'viejo', tipo: 'x', estado: 'running', ultimaActividad: 0 } }, tasks: {}, permisos: {}, preguntas: {}, editados: [] }
  const semilla: Record<string, [string, unknown]> = {
    activo: ['activo-1', true],
    plan: ['plan-1', PLAN],
    leido: ['leido-1', LEIDO],
    modelo: ['modelo-1', viejo],
  }
  on('state.get', async (_: unknown, e: any, next: any) => {
    const v = semilla[e.key]
    return v ? { value: { value: { shape: v[0], value: v[1] }, version: 1 }, version: 1 } : next(e)
  })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /sin agentes activos/ }))?.text).toBe('sin agentes activos')
  await ui.unmount()
})

// --- mapa braille ------------------------------------------------------------
const ANCHO = { ...PANE.props, bodyColumns: 120, scroll: { offset: 0, bodyRows: 18 } }
const EDITADO = 'src/carrito/cupon.ts'
const PERFIL_X = { lineas: 3, filas: [[0, 10], [2, 14], [0, 3]] }
const conEditado = () =>
  modeloCon((m) => {
    m.editados.push(EDITADO)
  })

test('terminal ancho con un editado → Raster del mapa y la columna conserva Avance y Gate', async ($, on) => {
  motor(on, { activo: true, plan: PLAN, leido: LEIDO, modelo: conEditado(), perfiles: { [EDITADO]: PERFIL_X } })

  const ui = await $.ui.mount({ ...PANE, props: ANCHO, surface: 'terminal' })
  expect(await ui.find({ type: 'Raster' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Avance/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Gate:/ })).toBeDefined()
  await ui.unmount()
})

test('sin mapa: escritorio, terminal estrecho, sin color o sin archivos', async ($, on) => {
  const semilla: Record<string, unknown> = { activo: true, plan: PLAN, leido: LEIDO, modelo: conEditado() }
  motor(on, semilla)
  const hayRaster = async (surface: 'terminal' | 'desktop', props: object) => {
    const ui = await $.ui.mount({ ...PANE, props, surface } as any)
    const r = await ui.find({ type: 'Raster' })
    await ui.unmount()
    return r !== undefined
  }

  expect(await hayRaster('desktop', ANCHO)).toBe(false)
  expect(await hayRaster('terminal', PANE.props)).toBe(false)
  semilla.apariencia = { paleta: 'ninguna', movimiento: true }
  expect(await hayRaster('terminal', ANCHO)).toBe(false)
  semilla.apariencia = { paleta: 'oscura', movimiento: true }
  semilla.modelo = modeloVacio()
  expect(await hayRaster('terminal', ANCHO)).toBe(false)
})

test('con mapa, «Te necesitan» va completa a todo el ancho', async ($, on) => {
  const modelo = conEditado()
  modelo.agentes.a1 = { nombre: 'backend', tipo: 'Backend', estado: 'running', ultimaActividad: Date.now() }
  modelo.permisos.t1 = { agenteId: 'a1', tool: 'Bash', desde: Date.now() }
  motor(on, { activo: true, plan: PLAN, leido: LEIDO, modelo })

  const ui = await $.ui.mount({ ...PANE, props: ANCHO, surface: 'terminal' })
  expect(await ui.find({ type: 'Raster' })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /Te necesitan/ }))?.text).toContain('backend espera un permiso: Bash · ↓ elegir agente, Enter abrir')
  await ui.unmount()
})

test('dimensionesMapa: umbral de columnas y mínimo de filas', () => {
  expect(dimensionesMapa(83, 18, 0)).toBeUndefined()
  expect(dimensionesMapa(120, 18, 0)).toEqual({ columnas: 120 - 38 - 1, filas: 15 })
  expect(dimensionesMapa(120, 18, 2)).toEqual({ columnas: 120 - 38 - 1, filas: 13 })
  expect(dimensionesMapa(120, 8, 0)).toBeUndefined()
})

test('con mapa, cada veredicto va en su línea de la columna', async ($, on) => {
  motor(on, { activo: true, plan: PLAN, leido: LEIDO, modelo: conEditado(), perfiles: { [EDITADO]: PERFIL_X } })

  const ui = await $.ui.mount({ ...PANE, props: ANCHO, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /^Gate:/ }))?.text).toBe('Gate: sin veredicto')
  expect((await ui.find({ type: 'Text', text: /^thermos:/ }))?.text).toBe('thermos: sin veredicto')
  expect((await ui.find({ type: 'Text', text: /^anti-slop:/ }))?.text).toBe('anti-slop: sin veredicto')
  await ui.unmount()
})

test('un fallo del mapa no tumba el panel: queda el layout sin mapa', async ($, on) => {
  const roto = { lineas: 3, filas: null }
  motor(on, { activo: true, plan: PLAN, leido: LEIDO, modelo: conEditado(), perfiles: { [EDITADO]: roto } })

  const ui = await $.ui.mount({ ...PANE, props: ANCHO, surface: 'terminal' })
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /Gate:/ }))?.text).toContain('Gate: sin veredicto')
  await ui.unmount()
})

test('anchoColumna: crece con el terminal entre 34 y 56', () => {
  expect(anchoColumna(84)).toBe(34)
  expect(anchoColumna(120)).toBe(38)
  expect(anchoColumna(150)).toBe(48)
  expect(anchoColumna(400)).toBe(56)
})

test('dimensionesMapa: acota a lo que acepta un Raster (512 × 256)', () => {
  expect(dimensionesMapa(1000, 400, 0)).toEqual({ columnas: 512, filas: 256 })
  expect(dimensionesMapa(500, 400, 0)).toEqual({ columnas: 500 - 56 - 1, filas: 256 })
})
