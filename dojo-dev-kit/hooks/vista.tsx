import type { HookFor } from 'claude-code'

import { situacion } from './alertas'
import { FASES, MINUTO, SIN_VEREDICTO } from './estado'
import type { Estado, EstadoObservado } from './estado'
import type { Modelo } from './modelo'
import { avance } from './plan'
import type { PlanLeido, TaskDeDominio } from './plan'

type Ctx = Parameters<HookFor<'session.start'>>[0]
// El elemento de `ui.render` y la continuación del hook, tal como los entrega el motor.
type Evento = Parameters<Ctx['ui']['resolve']>[0]
// Los atoms de register.tsx se leen allí (el escáner del motor solo lee fuentes declaradas en el mismo archivo).
// `leido` es el plan que dejó el tick (`null` si no se pudo leer) y `huella` la que consultó (`null` = no consultada).
export type Observado = {
  modelo: Modelo
  estado: EstadoObservado
  plan: string
  leido: PlanLeido | null
  huella: string | null
}

const ANCHO_BARRA = 10

// Primer dibujo del panel (ms). Dibujar es puro: no puede escribir un atom, así que la hora vive en el módulo
// y se reinicia si el mod se recarga.
let primerDibujo: number | undefined

// Apagado el panel, la cuenta del tiempo empieza de nuevo al próximo dibujo.
export function reiniciarReloj() {
  primerDibujo = undefined
}

function barra(hechas: number, total: number): string {
  const llenas = total === 0 ? 0 : Math.round((hechas / total) * ANCHO_BARRA)

  return '█'.repeat(llenas) + '░'.repeat(ANCHO_BARRA - llenas)
}

function reloj(ms: number): string {
  const seg = Math.max(0, Math.floor(ms / 1000))

  return `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}`
}

// «docs/carrito/plan.md» → «carrito».
function paquete(ruta: string): string {
  return ruta.split('/').filter(Boolean).at(-2) ?? 'sin plan'
}

const GLIFO = { completed: '✓', in_progress: '⟳', pending: '·' } as const

// `T<N> ✓` por cada task del dominio, en el orden que dejó `avance`.
function marcas(tasks: TaskDeDominio[]): string {
  return tasks.map((t) => `${t.etiqueta} ${GLIFO[t.estado]}`).join('  ')
}

// «gate: 3/9 · corriendo: unit · rojas: lint»: la capa por capa; nada si no corre ni hay rojas.
function lineaCapas(gate: Estado['gate']): string | undefined {
  if (!gate || gate.capas.length === 0) return undefined
  const nombres = (estado: string) => gate.capas.filter((c) => c.estado === estado).map((c) => c.nombre)
  const corriendo = nombres('corriendo')
  const rojas = nombres('roja')
  if (corriendo.length === 0 && rojas.length === 0) return undefined
  const hechas = gate.capas.length - corriendo.length

  return [
    `gate: ${hechas}/${gate.capas.length}`,
    ...(corriendo.length > 0 ? [`corriendo: ${corriendo.join(', ')}`] : []),
    ...(rojas.length > 0 ? [`rojas: ${rojas.join(', ')}`] : []),
  ].join(' · ')
}

function agentes(m: Modelo, ahora: number): string {
  const vivos = Object.values(m.agentes).filter((a) => !['completed', 'failed', 'killed'].includes(a.estado))
  if (vivos.length === 0) return 'Agentes  sin agentes activos'
  const filas = vivos.map((a) =>
    a.editando
      ? `✻ ${a.nombre} (edita ${a.editando})`
      : `✻ ${a.nombre} (idle ${Math.floor((ahora - a.ultimaActividad) / MINUTO)} min)`,
  )

  return `Agentes  ${filas.join(' · ')}`
}

// Síncrono y sin E/S: todo lo que dibuja viene de los atoms que leyó register.tsx.
export function dibujar($: Ctx, e: Evento, visto: Observado, umbralMin: number) {
  const { Box, Text } = $.ui.resolve(e)

  const ahora = Date.now()
  primerDibujo ??= ahora

  const { modelo: m, estado: obs, leido } = visto
  const { valor, enCurso, fase: actual, veredictos: v, alertas: intervenir } = situacion(
    m,
    obs,
    visto.plan,
    ahora,
    umbralMin,
    visto.huella ?? undefined,
  )
  const filas = leido ? avance(leido, m) : []
  // La columna del dominio mide lo que el más largo (mínimo 8) más un espacio: ninguno se pega a su barra.
  const anchoDominio = Math.max(8, ...filas.map((f) => f.dominio.length)) + 1
  const capas = v.gate === 'corriendo' || v.gate === 'rojo' ? lineaCapas(valor?.gate) : undefined

  const veredicto = [
    `Gate: ${v.gate}`,
    `thermos: ${v.thermos}`,
    `anti-slop: ${valor?.antiSlop?.estado ?? SIN_VEREDICTO}`,
    ...(obs.ok ? [] : ['estado ilegible']),
  ].join(' · ')

  return (
    <Box flexDirection="column">
      <Box flexDirection="row" justifyContent="space-between">
        <Text bold>
          Paquete: {enCurso ? paquete(enCurso) : 'sin plan'} · fase: {actual}
        </Text>
        <Text dimColor>{reloj(ahora - primerDibujo)}</Text>
      </Box>
      <Text>
        {FASES.map((f, i) => (
          <Text key={f}>
            {i > 0 && <Text dimColor> │ </Text>}
            <Text bold={f === actual} color={f === actual ? 'cyan' : undefined} dimColor={f !== actual}>
              {f === actual ? '●' : '○'} {f}
            </Text>
          </Text>
        ))}
      </Text>
      {intervenir.map((a) => (
        <Text key={a.causa} bold color="yellow">
          ⚠ Te necesitan: {a.texto}
        </Text>
      ))}
      {enCurso && !leido && <Text color="yellow">no se pudo leer el plan: sin barras de avance</Text>}
      {leido &&
        filas.map((f) => (
          <Text key={f.dominio}>
            {f.dominio.padEnd(anchoDominio)}
            {barra(f.hechas, f.total)} {f.hechas}/{f.total}   {marcas(f.tasks)}
          </Text>
        ))}
      {capas && <Text>{capas}</Text>}
      <Text>{agentes(m, ahora)}</Text>
      <Text color={obs.ok ? undefined : 'red'}>{veredicto}</Text>
    </Box>
  )
}
