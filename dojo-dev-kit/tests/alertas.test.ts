import { expect, test } from 'claude-code/testing'

import { alertas, fase, situacion, veredictos } from '../hooks/alertas'
import type { Estado } from '../hooks/estado'
import { modeloVacio } from '../hooks/modelo'
import type { Modelo } from '../hooks/modelo'

const PLAN = 'docs/nuevo/plan.md'
const T_FIN = '2026-11-28T12:00:00.000Z'
const FIN = Date.parse(T_FIN)
const AHORA = FIN + 60_000
const MIN = 60_000
const H = 'h'.repeat(64)
const OTRA = 'o'.repeat(64)

const gate = (extra: Partial<NonNullable<Estado['gate']>> = {}): NonNullable<Estado['gate']> => ({
  estado: 'verde',
  modo: 'plan',
  plan: PLAN,
  inicio: '2026-11-28T11:00:00.000Z',
  fin: T_FIN,
  capas: [],
  huella: H,
  ...extra,
})
const thermosOk = { fin: T_FIN, criticos: 0, importantes: 0, menores: 2, huella: H }
const estado = (extra: Partial<Estado> = {}): Estado => ({ version: 1, plan: PLAN, ...extra })
const modelo = (extra: Partial<Modelo> = {}): Modelo => ({ ...modeloVacio(), ...extra })
const causas = (m: Modelo, e: Estado | null, ahora = AHORA, umbral = 10, huella: string | undefined = H) =>
  alertas(m, e, PLAN, ahora, umbral, huella).map((a) => a.causa)

test('sin estado ni observaciones no hay alertas y los veredictos son sin veredicto', () => {
  expect(alertas(modelo(), null, PLAN, AHORA, 10)).toEqual([])
  expect(veredictos(null, modelo(), PLAN)).toEqual({ gate: 'sin veredicto', thermos: 'sin veredicto' })
})

test('permiso pendiente: alerta permiso:<id>, intervenir, con push y nombre del agente', () => {
  const m = modelo({
    agentes: { a1: { nombre: 'backend', tipo: 'Backend', estado: 'running', ultimaActividad: AHORA } },
    permisos: { tu1: { agenteId: 'a1', tool: 'Bash', desde: AHORA } },
  })
  const [a] = alertas(m, null, PLAN, AHORA, 10)
  expect(a).toMatchObject({ causa: 'permiso:tu1', nivel: 'intervenir', push: true })
  expect(a?.texto).toContain('backend')
  expect(a?.texto).toContain('Bash')
})

test('permiso de un agente: dice el comando y cómo responder', () => {
  const m = modelo({
    agentes: { a1: { nombre: 'backend', tipo: 'Backend', estado: 'running', ultimaActividad: AHORA } },
    permisos: { tu1: { agenteId: 'a1', tool: 'Bash', detalle: 'npm test', desde: AHORA } },
  })
  expect(alertas(m, null, PLAN, AHORA, 10)[0]?.texto).toBe(
    'backend espera un permiso: Bash «npm test» · ↓ elegir agente, Enter abrir',
  )
})

test('permiso sin agente: sin la indicación de ↓', () => {
  const m = modelo({ permisos: { tu1: { tool: 'Bash', desde: AHORA } } })
  expect(alertas(m, null, PLAN, AHORA, 10)[0]?.texto).toBe('un agente espera un permiso: Bash')
})

test('pregunta pendiente: alerta pregunta:<id> con push', () => {
  const m = modelo({ preguntas: { tq1: { agenteId: 'a1', desde: AHORA } } })
  expect(alertas(m, null, PLAN, AHORA, 10)).toEqual([
    expect.objectContaining({ causa: 'pregunta:tq1', nivel: 'intervenir', push: true }),
  ])
})

test('irreversibles.pendiente genera irreversible con push y bloquea commit', () => {
  const e = estado({ gate: gate(), thermos: thermosOk, irreversibles: { pendiente: true, motivo: 'migración 0011' } })
  const lista = alertas(modelo(), e, PLAN, AHORA, 10, H)
  const irr = lista.find((a) => a.causa === 'irreversible')
  expect(irr).toMatchObject({ nivel: 'intervenir', push: true })
  expect(irr?.texto).toContain('migración 0011')
  expect(lista.map((a) => a.causa)).not.toContain(`commit:${T_FIN}`)
})

test('gate verde modo plan + thermos sin abiertos vigentes: commit:<fin> con push', () => {
  const e = estado({ gate: gate(), thermos: thermosOk, irreversibles: { pendiente: false } })
  const lista = alertas(modelo({ ultimaEdicion: FIN - 1000 }), e, PLAN, AHORA, 10, H)
  expect(lista).toEqual([expect.objectContaining({ causa: `commit:${T_FIN}`, nivel: 'intervenir', push: true })])
  expect(veredictos(e, modelo({ ultimaEdicion: FIN - 1000 }), PLAN)).toEqual({ gate: 'verde', thermos: 'ok' })
})

test('edición 1 s después de gate.fin: gate desactualizado, sin commit', () => {
  const e = estado({ gate: gate(), thermos: thermosOk })
  const m = modelo({ ultimaEdicion: FIN + 1000 })
  expect(veredictos(e, m, PLAN).gate).toBe('desactualizado')
  expect(veredictos(e, m, PLAN).thermos).toBe('desactualizado')
  expect(causas(m, e)).not.toContain(`commit:${T_FIN}`)
})

test('edición anterior o igual a fin no desactualiza', () => {
  const e = estado({ gate: gate(), thermos: thermosOk })
  expect(veredictos(e, modelo({ ultimaEdicion: FIN }), PLAN)).toEqual({ gate: 'verde', thermos: 'ok' })
})

test('gate modo parcial verde: sin veredicto y sin commit', () => {
  const e = estado({ gate: gate({ modo: 'parcial' }), thermos: thermosOk })
  expect(veredictos(e, modelo(), PLAN).gate).toBe('sin veredicto')
  expect(causas(modelo(), e)).not.toContain(`commit:${T_FIN}`)
})

test('gate modo diff verde: sin veredicto y sin commit', () => {
  const e = estado({ gate: gate({ modo: 'diff' }), thermos: thermosOk })
  expect(veredictos(e, modelo(), PLAN).gate).toBe('sin veredicto')
  expect(causas(modelo(), e)).not.toContain(`commit:${T_FIN}`)
})

test('gate modo todo verde vale para el cierre', () => {
  const e = estado({ gate: gate({ modo: 'todo' }), thermos: thermosOk })
  expect(causas(modelo(), e)).toContain(`commit:${T_FIN}`)
})

test('plan del estado distinto al en curso: gate sin veredicto, sin commit ni gate-rojo', () => {
  const e: Estado = { version: 1, plan: 'docs/viejo/plan.md', gate: gate({ plan: undefined, estado: 'rojo' }), thermos: thermosOk }
  expect(veredictos(e, modelo(), PLAN)).toEqual({ gate: 'sin veredicto', thermos: 'sin veredicto' })
  expect(alertas(modelo(), e, PLAN, AHORA, 10)).toEqual([])
})

test('gate.plan distinto al en curso: sin veredicto aunque estado.plan coincida', () => {
  const e = estado({ gate: gate({ plan: 'docs/viejo/plan.md' }), thermos: thermosOk })
  expect(veredictos(e, modelo(), PLAN).gate).toBe('sin veredicto')
  expect(causas(modelo(), e)).not.toContain(`commit:${T_FIN}`)
})

test('thermos con importantes abiertos: con abiertos, sin commit y sin alerta de críticos', () => {
  const e = estado({ gate: gate(), thermos: { ...thermosOk, importantes: 1 } })
  expect(veredictos(e, modelo(), PLAN).thermos).toBe('con abiertos')
  expect(causas(modelo(), e)).toEqual([])
})

test('gate rojo vigente: gate-rojo:<fin> con push', () => {
  const e = estado({ gate: gate({ estado: 'rojo' }) })
  expect(alertas(modelo(), e, PLAN, AHORA, 10)).toEqual([
    expect.objectContaining({ causa: `gate-rojo:${T_FIN}`, nivel: 'intervenir', push: true }),
  ])
})

test('gate rojo desactualizado por una edición posterior: la alerta se va', () => {
  const e = estado({ gate: gate({ estado: 'rojo' }) })
  expect(causas(modelo({ ultimaEdicion: FIN + 1 }), e)).toEqual([])
})

test('thermos con críticos: thermos-criticos:<fin> con push y sin commit', () => {
  const e = estado({ gate: gate(), thermos: { ...thermosOk, criticos: 1 } })
  const lista = alertas(modelo(), e, PLAN, AHORA, 10)
  expect(lista).toEqual([
    expect.objectContaining({ causa: `thermos-criticos:${T_FIN}`, nivel: 'intervenir', push: true }),
  ])
})

test('estado sin thermos y gate corriendo: gate-sin-thermos:<inicio>', () => {
  const inicio = '2026-11-28T11:30:00.000Z'
  const e = estado({ gate: { estado: 'corriendo', modo: 'plan', plan: PLAN, inicio, capas: [] } })
  expect(veredictos(e, modelo(), PLAN).gate).toBe('corriendo')
  expect(alertas(modelo(), e, PLAN, AHORA, 10)).toEqual([
    expect.objectContaining({ causa: `gate-sin-thermos:${inicio}`, nivel: 'intervenir', push: false }),
  ])
})

test('gate corriendo con thermos: no hay gate-sin-thermos', () => {
  const e = estado({ gate: { estado: 'corriendo', modo: 'plan', plan: PLAN, inicio: T_FIN, capas: [] }, thermos: thermosOk })
  expect(causas(modelo(), e)).toEqual([])
})

test('agente running 11 min sin actividad con umbral 10: inactivo:<id>', () => {
  const m = modelo({ agentes: { a1: { nombre: 'qa', tipo: 'QA', estado: 'running', ultimaActividad: AHORA - 11 * MIN } } })
  const [a] = alertas(m, null, PLAN, AHORA, 10)
  expect(a).toMatchObject({ causa: 'inactivo:a1', nivel: 'intervenir', push: false })
  expect(a?.texto).toContain('qa')
})

test('agente con 9 min sin actividad con umbral 10: nada', () => {
  const m = modelo({ agentes: { a1: { nombre: 'qa', tipo: 'QA', estado: 'running', ultimaActividad: AHORA - 9 * MIN } } })
  expect(alertas(m, null, PLAN, AHORA, 10)).toEqual([])
})

test('agente idle (espera legítima) no alerta por inactividad', () => {
  const m = modelo({ agentes: { a1: { nombre: 'qa', tipo: 'QA', estado: 'idle', ultimaActividad: AHORA - 30 * MIN } } })
  expect(alertas(m, null, PLAN, AHORA, 10)).toEqual([])
})

test('task con 2 reaperturas: reabierta:<id>; con 1 nada', () => {
  const task = (reaperturas: number) => ({ id: '7', titulo: 'T3 x', n: 3, estado: 'in_progress' as const, reaperturas })
  expect(alertas(modelo({ tasks: { '7': task(2) } }), null, PLAN, AHORA, 10)).toEqual([
    expect.objectContaining({ causa: 'reabierta:7', nivel: 'intervenir', push: false }),
  ])
  expect(alertas(modelo({ tasks: { '7': task(1) } }), null, PLAN, AHORA, 10)).toEqual([])
})

test('fase: sin tasks es Plan; abiertas es Tasks', () => {
  expect(fase(modelo(), null)).toBe('Plan')
  const t = (estado: 'pending' | 'in_progress' | 'completed') => ({ id: '1', titulo: 'T1', n: 1, estado, reaperturas: 0 })
  expect(fase(modelo({ tasks: { '1': t('in_progress') } }), null)).toBe('Tasks')
  expect(fase(modelo({ tasks: { '1': t('completed'), '2': { ...t('pending'), id: '2' } } }), null)).toBe('Tasks')
})

test('fase: todas cerradas sin anti-slop ni thermos es anti-slop; con anti-slop es thermos', () => {
  const cerradas = modelo({ tasks: { '1': { id: '1', titulo: 'T1', n: 1, estado: 'completed', reaperturas: 0 } } })
  expect(fase(cerradas, null)).toBe('anti-slop')
  expect(fase(cerradas, estado({ antiSlop: { estado: 'igual' } }))).toBe('thermos')
})

test('fase: cerradas con thermos y sin gate es gate; gate corriendo es gate', () => {
  const cerradas = modelo({ tasks: { '1': { id: '1', titulo: 'T1', n: 1, estado: 'completed', reaperturas: 0 } } })
  expect(fase(cerradas, estado({ thermos: thermosOk }))).toBe('gate')
  const corriendo = estado({ gate: { estado: 'corriendo', modo: 'plan', plan: PLAN, inicio: T_FIN, capas: [] } })
  expect(fase(modelo(), corriendo, PLAN)).toBe('gate')
})

test('fase: gate verde vigente es Informe; verde desactualizado vuelve a gate', () => {
  const e = estado({ gate: gate(), thermos: thermosOk })
  const cerradas = { '1': { id: '1', titulo: 'T1', n: 1, estado: 'completed' as const, reaperturas: 0 } }
  expect(fase(modelo({ tasks: cerradas, ultimaEdicion: FIN }), e, PLAN)).toBe('Informe')
  expect(fase(modelo({ tasks: cerradas, ultimaEdicion: FIN + 1000 }), e, PLAN)).toBe('gate')
})

test('planEnCurso undefined: sin veredicto y sin commit aunque el estado sea verde', () => {
  const e: Estado = { version: 1, plan: 'docs/viejo/plan.md', gate: gate({ plan: 'docs/viejo/plan.md' }), thermos: thermosOk }
  expect(veredictos(e, modelo(), undefined)).toEqual({ gate: 'sin veredicto', thermos: 'sin veredicto' })
  expect(alertas(modelo(), e, undefined, AHORA, 10).map((a) => a.causa)).not.toContain(`commit:${T_FIN}`)
  const propio = estado({ gate: gate(), thermos: thermosOk })
  expect(alertas(modelo(), propio, undefined, AHORA, 10)).toEqual([])
})

test('estado sin plan: sin veredicto y sin commit', () => {
  const e: Estado = { version: 1, gate: gate(), thermos: thermosOk }
  expect(veredictos(e, modelo(), PLAN)).toEqual({ gate: 'sin veredicto', thermos: 'sin veredicto' })
  expect(causas(modelo(), e)).not.toContain(`commit:${T_FIN}`)
})

test('gate sin plan: sin veredicto de gate y sin commit', () => {
  const e = estado({ gate: gate({ plan: undefined }), thermos: thermosOk })
  expect(veredictos(e, modelo(), PLAN).gate).toBe('sin veredicto')
  expect(causas(modelo(), e)).not.toContain(`commit:${T_FIN}`)
})

test('gate verde sin fin: sin veredicto y sin commit', () => {
  const e = estado({ gate: gate({ fin: undefined }), thermos: thermosOk })
  expect(veredictos(e, modelo(), PLAN).gate).toBe('sin veredicto')
  expect(causas(modelo(), e)).toEqual([])
})

test('agente con exactamente 10 min sin actividad y umbral 10: no alerta', () => {
  const m = modelo({ agentes: { a1: { nombre: 'qa', tipo: 'QA', estado: 'running', ultimaActividad: AHORA - 10 * MIN } } })
  expect(alertas(m, null, PLAN, AHORA, 10)).toEqual([])
})

test('fase sin planEnCurso nunca es Informe', () => {
  const e = estado({ gate: gate(), thermos: thermosOk })
  expect(fase(modelo(), e)).not.toBe('Informe')
  expect(fase(modelo(), e, undefined)).not.toBe('Informe')
})

const cerradas = { '1': { id: '1', titulo: 'T1', n: 1, estado: 'completed' as const, reaperturas: 0 } }
const COMMIT = `commit:${T_FIN}`

test('huellas iguales (gate, thermos y actual): te toca commitear', () => {
  const e = estado({ gate: gate(), thermos: thermosOk })
  expect(causas(modelo(), e, AHORA, 10, H)).toContain(COMMIT)
})

test('gate.huella distinta de la actual: sin commit y gate desactualizado', () => {
  const e = estado({ gate: gate(), thermos: thermosOk })
  expect(causas(modelo(), e, AHORA, 10, OTRA)).not.toContain(COMMIT)
  expect(veredictos(e, modelo(), PLAN, OTRA).gate).toBe('desactualizado')
  expect(veredictos(e, modelo(), PLAN, OTRA).thermos).toBe('desactualizado')
})

test('thermos.huella distinta de la del gate: sin commit aunque el gate coincida con la actual', () => {
  const e = estado({ gate: gate(), thermos: { ...thermosOk, huella: OTRA } })
  expect(causas(modelo(), e, AHORA, 10, H)).not.toContain(COMMIT)
  expect(veredictos(e, modelo(), PLAN, H)).toEqual({ gate: 'verde', thermos: 'desactualizado' })
})

test('sin huella (del gate, del thermos o la actual): sin commit', () => {
  const sinGate = estado({ gate: gate({ huella: undefined }), thermos: thermosOk })
  const sinThermos = estado({ gate: gate(), thermos: { ...thermosOk, huella: undefined } })
  const completo = estado({ gate: gate(), thermos: thermosOk })
  expect(causas(modelo(), sinGate, AHORA, 10, H)).not.toContain(COMMIT)
  expect(causas(modelo(), sinThermos, AHORA, 10, H)).not.toContain(COMMIT)
  expect(alertas(modelo(), completo, PLAN, AHORA, 10).map((a) => a.causa)).not.toContain(COMMIT)
  expect(causas(modelo(), completo, AHORA, 10, '')).not.toContain(COMMIT)
})

test('huella actual no disponible tras consultarla (cadena vacía): el veredicto se ve sin veredicto', () => {
  const e = estado({ gate: gate(), thermos: thermosOk })
  expect(veredictos(e, modelo(), PLAN, '')).toEqual({ gate: 'sin veredicto', thermos: 'sin veredicto' })
})

test('la regla de ultimaEdicion se mantiene aunque las huellas coincidan', () => {
  const e = estado({ gate: gate(), thermos: thermosOk })
  expect(causas(modelo({ ultimaEdicion: FIN + 1 }), e, AHORA, 10, H)).not.toContain(COMMIT)
})

test('irreversible informativa (pendiente false con motivo): commit permitido y el texto lo dice', () => {
  const e = estado({ gate: gate(), thermos: thermosOk, irreversibles: { pendiente: false, motivo: 'db:push' } })
  const lista = alertas(modelo(), e, PLAN, AHORA, 10, H)
  expect(lista.map((a) => a.causa)).toEqual([COMMIT])
  expect(lista[0]?.texto).toBe(
    'gate verde y thermos sin abiertos: te toca commitear (pendiente: db:push, la corres tú)',
  )
})

test('irreversible pendiente true sigue bloqueando el commit y dispara irreversible', () => {
  const e = estado({ gate: gate(), thermos: thermosOk, irreversibles: { pendiente: true, motivo: 'db:push' } })
  expect(causas(modelo(), e, AHORA, 10, H)).toEqual(['irreversible'])
})

test('commit sin irreversibles: el texto no lleva pendiente', () => {
  const e = estado({ gate: gate(), thermos: thermosOk })
  expect(alertas(modelo(), e, PLAN, AHORA, 10, H)[0]?.texto).toBe('gate verde y thermos sin abiertos: te toca commitear')
})

test('Informe exige gate verde vigente Y thermos ok', () => {
  const con = (thermos: NonNullable<Estado['thermos']> | undefined) =>
    fase(modelo({ tasks: cerradas }), estado({ gate: gate(), thermos }), PLAN)
  expect(con(thermosOk)).toBe('Informe')
  expect(con({ ...thermosOk, importantes: 1 })).not.toBe('Informe')
  expect(con(undefined)).not.toBe('Informe')
})

test('situacion: una sola derivación con valor, enCurso, fase, veredictos y alertas', () => {
  const e = estado({ gate: gate(), thermos: thermosOk })
  const m = modelo({ tasks: cerradas })
  const s = situacion(m, { ok: true, valor: e }, '', AHORA, 10, H)
  expect(s.valor).toBe(e)
  expect(s.enCurso).toBe(PLAN)
  expect(s.fase).toBe('Informe')
  expect(s.veredictos).toEqual({ gate: 'verde', thermos: 'ok' })
  expect(s.alertas.map((a) => a.causa)).toEqual([COMMIT])
})

test('situacion: el plan del atom manda sobre el del archivo; ilegible usa el último bueno', () => {
  const e = estado({ gate: gate(), thermos: thermosOk })
  expect(situacion(modelo(), { ok: true, valor: e }, 'docs/otro/plan.md', AHORA, 10, H).veredictos.gate).toBe(
    'sin veredicto',
  )
  const ilegible = situacion(modelo(), { ok: false, ultimo: e }, '', AHORA, 10, H)
  expect(ilegible.valor).toBe(e)
  expect(ilegible.veredictos.gate).toBe('verde')
  expect(situacion(modelo(), { ok: true, valor: null }, '', AHORA, 10).enCurso).toBeUndefined()
})
