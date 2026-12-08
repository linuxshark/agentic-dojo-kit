// Fase y alertas de intervención. Puro: sin `$`.
import { FASES, MINUTO, SIN_VEREDICTO, efectivo } from './estado'
import type { Estado, EstadoObservado, Fase } from './estado'
import { conRespaldo } from './modelo'
import type { Modelo } from './modelo'

export type { Estado, Fase }

export type Alerta = { causa: string; nivel: 'intervenir' | 'info'; texto: string; push: boolean }

export type VeredictoGate = 'verde' | 'rojo' | 'corriendo' | typeof SIN_VEREDICTO | 'desactualizado'
export type VeredictoThermos = 'ok' | 'con abiertos' | typeof SIN_VEREDICTO | 'desactualizado'
export type Veredictos = { gate: VeredictoGate; thermos: VeredictoThermos }

// La huella actual del árbol: `undefined` = no consultada; `''` = consultada sin resultado.
export type HuellaActual = string | undefined

// Un veredicto es viejo si hubo una edición posterior a su `fin`.
function viejo(fin: string | undefined, modelo: Modelo): boolean {
  if (fin === undefined || modelo.ultimaEdicion === undefined) return false
  return modelo.ultimaEdicion > Date.parse(fin)
}

// Una huella propia que difiere de la actual deja el veredicto atrás; sin una de las dos no se puede afirmar.
function huellaDistinta(propia: string | undefined, actual: HuellaActual): boolean {
  return propia !== undefined && actual !== undefined && actual !== '' && propia !== actual
}

export function veredictos(
  estado: Estado | null,
  modelo: Modelo,
  planEnCurso: string | undefined,
  huellaActual?: HuellaActual,
): Veredictos {
  const sin: Veredictos = { gate: SIN_VEREDICTO, thermos: SIN_VEREDICTO }
  // Sin plan en curso, o con un archivo que no es de este paquete, no hay veredicto para el cierre.
  if (!estado || planEnCurso === undefined || estado.plan !== planEnCurso) return sin
  const g = estado.gate

  let gate: VeredictoGate = SIN_VEREDICTO
  if (g && g.plan === planEnCurso && (g.modo === 'plan' || g.modo === 'todo')) {
    if (g.estado === 'corriendo') gate = 'corriendo'
    else if (g.fin === undefined) gate = SIN_VEREDICTO
    else if (viejo(g.fin, modelo) || huellaDistinta(g.huella, huellaActual)) gate = 'desactualizado'
    else gate = g.estado
  }

  let thermos: VeredictoThermos = SIN_VEREDICTO
  const t = estado.thermos
  if (t) {
    if (viejo(t.fin, modelo) || huellaDistinta(t.huella, huellaActual)) thermos = 'desactualizado'
    else thermos = t.criticos > 0 || t.importantes > 0 ? 'con abiertos' : 'ok'
  }

  // Consultada la huella sin respuesta, un veredicto verde no se puede afirmar.
  if (huellaActual === '') {
    if (gate === 'verde') gate = SIN_VEREDICTO
    if (thermos === 'ok') thermos = SIN_VEREDICTO
  }
  return { gate, thermos }
}

// Todo lo del commit salvo la huella actual: es la condición para ir a pedirla.
export function listoParaHuella(estado: Estado | null, v: Veredictos): boolean {
  const g = estado?.gate
  const t = estado?.thermos
  return (
    g !== undefined &&
    t !== undefined &&
    v.gate === 'verde' &&
    v.thermos === 'ok' &&
    estado?.irreversibles?.pendiente !== true &&
    g.fin !== undefined &&
    g.huella !== undefined &&
    g.huella === t.huella
  )
}

function faseDe(modelo: Modelo, estado: Estado | null, v: Veredictos): Fase {
  const [plan, tasksFase, antiSlop, thermos, gate, informe] = FASES
  if (v.gate === 'corriendo') return gate
  if (v.gate === 'verde' && v.thermos === 'ok') return informe
  const tasks = Object.values(modelo.tasks)
  if (tasks.length === 0) return plan
  if (tasks.some((t) => t.estado !== 'completed')) return tasksFase
  if (estado?.thermos === undefined) return estado?.antiSlop === undefined ? antiSlop : thermos
  return gate
}

export function fase(
  modelo: Modelo,
  estado: Estado | null,
  planEnCurso?: string,
  huellaActual?: HuellaActual,
): Fase {
  return faseDe(modelo, estado, veredictos(estado, modelo, planEnCurso, huellaActual))
}

function nombreDe(modelo: Modelo, agenteId: string | undefined): string {
  return (agenteId !== undefined ? modelo.agentes[agenteId]?.nombre : undefined) ?? 'un agente'
}

function alertasDe(
  modelo: Modelo,
  estado: Estado | null,
  v: Veredictos,
  ahora: number,
  umbralMin: number,
  huellaActual: HuellaActual,
): Alerta[] {
  const lista: Alerta[] = []
  const intervenir = (causa: string, texto: string, push: boolean) =>
    lista.push({ causa, nivel: 'intervenir', texto, push })

  for (const [id, p] of Object.entries(modelo.permisos))
    intervenir(
      `permiso:${id}`,
      // El permiso de un agente espera en su vista: se dice qué pide y cómo llegar a él.
      `${nombreDe(modelo, p.agenteId)} espera un permiso: ${p.tool}${p.detalle ? ` «${p.detalle}»` : ''}${
        p.agenteId !== undefined ? ' · ↓ elegir agente, Enter abrir' : ''
      }`,
      true,
    )
  for (const [id, p] of Object.entries(modelo.preguntas))
    intervenir(`pregunta:${id}`, `${nombreDe(modelo, p.agenteId)} te hace una pregunta`, true)

  const irreversible = estado?.irreversibles
  if (irreversible?.pendiente === true) {
    const motivo = irreversible.motivo
    intervenir('irreversible', `cambio irreversible pide tu aprobación${motivo ? `: ${motivo}` : ''}`, true)
  }

  const g = estado?.gate
  const t = estado?.thermos
  // Commit: gate y thermos vigentes y de la misma huella que el árbol de ahora.
  if (g && listoParaHuella(estado, v) && huellaActual !== undefined && huellaActual === g.huella) {
    const informativa = irreversible?.pendiente === false && irreversible.motivo
    const aparte = informativa ? ` (pendiente: ${informativa}, la corres tú)` : ''
    intervenir(`commit:${g.fin}`, `gate verde y thermos sin abiertos: te toca commitear${aparte}`, true)
  }
  if (g && v.gate === 'rojo' && g.fin !== undefined) intervenir(`gate-rojo:${g.fin}`, 'el gate quedó rojo', true)
  if (t && v.thermos === 'con abiertos' && t.criticos > 0)
    intervenir(`thermos-criticos:${t.fin}`, `thermos dejó ${t.criticos} crítico(s) abiertos`, true)
  if (g && v.gate === 'corriendo' && !t)
    intervenir(`gate-sin-thermos:${g.inicio}`, 'el gate de cierre corre sin thermos: falta correrlo', false)

  for (const [id, a] of Object.entries(modelo.agentes)) {
    if (a.estado !== 'running') continue
    const min = Math.floor((ahora - a.ultimaActividad) / MINUTO)
    if (ahora - a.ultimaActividad > umbralMin * MINUTO)
      intervenir(`inactivo:${id}`, `${a.nombre} lleva ${min} min sin actividad`, false)
  }
  for (const task of Object.values(modelo.tasks))
    if (task.reaperturas >= 2)
      intervenir(`reabierta:${task.id}`, `${task.titulo || task.id} se reabrió ${task.reaperturas} veces`, false)

  return lista
}

export function alertas(
  modelo: Modelo,
  estado: Estado | null,
  planEnCurso: string | undefined,
  ahora: number,
  umbralMin: number,
  huellaActual?: HuellaActual,
): Alerta[] {
  return alertasDe(modelo, estado, veredictos(estado, modelo, planEnCurso, huellaActual), ahora, umbralMin, huellaActual)
}

export type Situacion = {
  valor: Estado | null
  // El modelo con las tasks de respaldo: el avance de la vista sale de aquí.
  modelo: Modelo
  enCurso: string | undefined
  fase: Fase
  veredictos: Veredictos
  alertas: Alerta[]
}

// La única derivación: el tick y el dibujo la comparten, con los veredictos calculados una vez.
// `plan` es el del atom ('' si no se conoce: manda el del archivo).
export function situacion(
  modelo: Modelo,
  obs: EstadoObservado,
  plan: string,
  ahora: number,
  umbralMin: number,
  huellaActual?: HuellaActual,
): Situacion {
  const valor = efectivo(obs)
  const enCurso = plan || valor?.plan || undefined
  // Sin TaskCreate, el avance sale de los nombres de los agentes (respaldo de modelo.ts).
  const m = conRespaldo(modelo)
  const v = veredictos(valor, m, enCurso, huellaActual)

  return {
    valor,
    modelo: m,
    enCurso,
    fase: faseDe(m, valor, v),
    veredictos: v,
    alertas: alertasDe(m, valor, v, ahora, umbralMin, huellaActual),
  }
}
