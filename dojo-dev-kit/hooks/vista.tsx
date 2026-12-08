import type { HookFor } from 'claude-code'

import { situacion } from './alertas'
import type { VeredictoGate, VeredictoThermos } from './alertas'
import { FASES, MINUTO, SIN_VEREDICTO } from './estado'
import type { Estado, EstadoObservado, Fase } from './estado'
import type { Modelo } from './modelo'
import { CLARA, OSCURA, cuadro, seleccion } from './mapa'
import type { EntradaCuadro } from './mapa'
import type { Perfil } from './perfil'
import { avance } from './plan'
import type { PlanLeido } from './plan'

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
  perfiles: Record<string, Perfil | null>
  apariencia: Apariencia
  delPlan: string[]
}

// Cómo se dibuja el mapa en este terminal: paleta (o ninguna, sin mapa) y si hay movimiento.
export type Apariencia = { paleta: 'oscura' | 'clara' | 'ninguna'; movimiento: boolean }

const ANCHO_BARRA = 10

// Primer dibujo del panel (ms). Dibujar es puro: no puede escribir un atom, así que la hora vive en el módulo
// y se reinicia si el mod se recarga.
let primerDibujo: number | undefined

// Apagado el panel, la cuenta del tiempo empieza de nuevo al próximo dibujo.
export function reiniciarReloj() {
  primerDibujo = undefined
}

function llenas(hechas: number, total: number): number {
  return total === 0 ? 0 : Math.round((hechas / total) * ANCHO_BARRA)
}

// Los nombres de agente alineados en columna (mínimo 12).
function anchoAgente(vivos: { nombre: string }[]): number {
  return Math.max(12, ...vivos.map((a) => a.nombre.length)) + 2
}

function reloj(ms: number): string {
  const seg = Math.max(0, Math.floor(ms / 1000))

  return `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}`
}

// «docs/carrito/plan.md» → «carrito».
function paquete(ruta: string): string {
  return ruta.split('/').filter(Boolean).at(-2) ?? 'sin plan'
}

// `?`: QA terminó pero nadie registró su veredicto (respaldo por nombre de agente); no cuenta como hecha.
const GLIFO = { completed: '✓', revisada: '?', in_progress: '⟳', pending: '·' } as const
const COLOR_TASK = { completed: 'success', revisada: 'warning', in_progress: 'claude', pending: 'inactive' } as const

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

// Lo que pasa en cada fase, en una línea en cursiva bajo el riel.
const QUE_PASA: Record<Fase, string> = {
  Plan: 'Validando spec y plan antes de implementar',
  Tasks: 'El team implementa las tasks del plan',
  'anti-slop': 'Revisando el diff contra anti-slop',
  thermos: 'Revisión thermos del diff',
  gate: 'Corriendo el gate',
  Informe: 'Gate y thermos en verde: informe y commit',
}

const COLOR_GATE: Record<VeredictoGate, string> = {
  verde: 'success',
  rojo: 'error',
  corriendo: 'claude',
  desactualizado: 'warning',
  [SIN_VEREDICTO]: 'inactive',
}
const COLOR_THERMOS: Record<VeredictoThermos, string> = {
  ok: 'success',
  'con abiertos': 'error',
  desactualizado: 'warning',
  [SIN_VEREDICTO]: 'inactive',
}
const COLOR_ANTI_SLOP: Record<string, string> = { igual: 'success', bajó: 'success', subió: 'warning' }

const terminado = (estado: string) => ['completed', 'failed', 'killed'].includes(estado)

// El mapa cabe si el panel es ancho y deja al menos MIN_FILAS para él tras cabecera, riel, línea y alertas.
export const UMBRAL_COLUMNAS = 84
// La columna junto al mapa crece con el terminal: un 32 % del ancho, entre 34 y 56 columnas.
const COLUMNA_MIN = 34
const COLUMNA_MAX = 56
const COLUMNA_FRACCION = 0.32

export function anchoColumna(columnas: number): number {
  return Math.min(Math.max(Math.round(columnas * COLUMNA_FRACCION), COLUMNA_MIN), COLUMNA_MAX)
}
const MIN_FILAS = 6
const FILAS_CABECERA = 3

export function dimensionesMapa(
  columnas: number,
  filasCuerpo: number,
  alertas: number,
): { columnas: number; filas: number } | undefined {
  if (columnas < UMBRAL_COLUMNAS) return undefined
  const filas = filasCuerpo - FILAS_CABECERA - alertas
  if (filas < MIN_FILAS) return undefined
  // Lo más que acepta un Raster: 512 columnas por 256 filas.
  return { columnas: Math.min(columnas - anchoColumna(columnas) - 1, 512), filas: Math.min(filas, 256) }
}

const PALETAS = { oscura: OSCURA, clara: CLARA } as const

// Síncrono y sin E/S: todo lo que dibuja viene de los atoms que leyó register.tsx.
// `alMapa` recibe la entrada del cuadro dibujado (register la usa para animar con `$.ui.blit`).
export function dibujar(
  $: Ctx,
  e: Evento,
  visto: Observado,
  umbralMin: number,
  alMapa?: (entrada: EntradaCuadro | undefined) => void,
) {
  const elementos = $.ui.resolve(e)
  const { Box, Text } = elementos
  // `Raster` solo existe entre los elementos de la terminal.
  const Raster = 'Raster' in elementos ? elementos.Raster : undefined
  const terminal = e.surface === 'terminal'

  const ahora = Date.now()
  primerDibujo ??= ahora

  const { modelo: m, estado: obs, leido } = visto
  const { valor, modelo: conTasks, enCurso, fase: actual, veredictos: v, alertas: intervenir } = situacion(
    m,
    obs,
    visto.plan,
    ahora,
    umbralMin,
    visto.huella ?? undefined,
  )
  const filas = leido ? avance(leido, conTasks) : []
  // La columna del dominio mide lo que el más largo (mínimo 8) más un espacio: ninguno se pega a su barra.
  const anchoDominio = Math.max(8, ...filas.map((f) => f.dominio.length)) + 1
  const capas = v.gate === 'corriendo' || v.gate === 'rojo' ? lineaCapas(valor?.gate) : undefined
  // Anti-slop, como gate y thermos, solo cuenta si el archivo es del plan en curso.
  const antiSlop = (valor?.plan === enCurso ? valor?.antiSlop?.estado : undefined) ?? SIN_VEREDICTO
  const vivos = Object.values(m.agentes).filter((a) => !terminado(a.estado))
  const trabajando = vivos.filter((a) => a.editando).length
  const iActual = FASES.indexOf(actual)
  const props = 'props' in e ? (e.props as { bodyColumns?: number; scroll?: { bodyRows?: number } }) : {}
  const columnas = props.bodyColumns || 80

  // El mapa: solo en terminal (Raster), con color, con archivos y si cabe. Un fallo al calcularlo deja el panel
  // sin mapa, nunca sin panel. `?? …`: durante una recarga del mod un atom nuevo puede llegar sin valor.
  let mapa: { entrada: EntradaCuadro; celdas: string } | undefined
  try {
    const archivos = seleccion(m, visto.delPlan ?? [], visto.perfiles ?? {})
    const paleta = visto.apariencia?.paleta
    const dim =
      terminal && Raster && paleta && paleta !== 'ninguna' && archivos.length > 0
        ? dimensionesMapa(columnas, props.scroll?.bodyRows ?? 0, intervenir.length)
        : undefined
    if (dim && paleta && paleta !== 'ninguna') {
      // Verde por task hecha: no hay atribución fiable archivo → task, así que no se deduce (ver el diseño).
      const entrada: EntradaCuadro = {
        ...dim,
        paleta: PALETAS[paleta],
        movimiento: visto.apariencia.movimiento,
        archivos,
        perfiles: visto.perfiles ?? {},
        modelo: m,
        hechos: [],
      }
      mapa = { entrada, celdas: cuadro(entrada, ahora) }
    }
  } catch {
    mapa = undefined
  }
  const entrada = mapa?.entrada
  alMapa?.(entrada)
  const ancho = entrada ? anchoColumna(columnas) : columnas

  // Título de sección con su resumen y una línea fina hasta el borde (solo en terminal).
  const seccion = (titulo: string, nota: string) => (
    <Text wrap="truncate">
      <Text bold>{titulo}</Text>
      {nota && <Text color="inactive">{`  ${nota}`}</Text>}
      {terminal && (
        <Text color="subtle">{` ${'─'.repeat(Math.max(ancho - titulo.length - nota.length - 4, 0))}`}</Text>
      )}
    </Text>
  )
  const veredicto = (nombre: string, valorV: string, color: string) => (
    <Text>
      <Text color="inactive">{nombre}: </Text>
      <Text color={color} bold={color !== 'inactive'}>
        {valorV}
      </Text>
    </Text>
  )
  const totalTasks = filas.length > 0 ? `${filas.reduce((s, f) => s + f.hechas, 0)}/${filas.reduce((s, f) => s + f.total, 0)} tasks` : ''
  const resumenAgentes =
    vivos.length === 0
      ? ''
      : [trabajando > 0 ? `${trabajando} editando` : '', `${vivos.length - trabajando} en espera`].filter(Boolean).join(' · ')

  const cabecera = (
    <Box flexDirection="row" justifyContent="space-between">
      <Text wrap="truncate">
        <Text color="claude">✻ </Text>
        <Text bold>Paquete: {enCurso ? paquete(enCurso) : 'sin plan'}</Text>
        <Text color="inactive"> · fase: </Text>
        <Text bold color="claude">
          {actual}
        </Text>
      </Text>
      <Text bold>{reloj(ahora - primerDibujo)}</Text>
    </Box>
  )
  const riel = (
    <Text wrap="truncate">
      {FASES.map((f, i) => (
        <Text key={f}>
          {i > 0 && <Text color="subtle"> ─ </Text>}
          {f === actual ? (
            <Text bold inverse color="claude">{` ◉ ${f} `}</Text>
          ) : (
            <Text color={i < iActual ? 'text' : 'inactive'}>
              {i < iActual ? '●' : '○'} {f}
            </Text>
          )}
        </Text>
      ))}
    </Text>
  )
  const quePasa = (
    <Text italic color="inactive">
      {QUE_PASA[actual]}
    </Text>
  )
  const alertas = intervenir.map((a) => (
    <Text key={a.causa} wrap="wrap">
      <Text bold inverse color="warning">{' ⚠ Te necesitan '}</Text>
      <Text color="warning">{` ${a.texto}`}</Text>
    </Text>
  ))
  const filasAvance = [
    ...(enCurso && !leido ? [<Text key="ilegible" color="warning">no se pudo leer el plan: sin barras de avance</Text>] : []),
    ...(leido
      ? filas.map((f) => (
          <Text key={f.dominio} wrap="truncate">
            <Text>{f.dominio.padEnd(anchoDominio)}</Text>
            <Text color={f.total > 0 && f.hechas === f.total ? 'success' : 'claude'}>{'█'.repeat(llenas(f.hechas, f.total))}</Text>
            <Text color="subtle">{'░'.repeat(ANCHO_BARRA - llenas(f.hechas, f.total))}</Text>
            <Text bold> {f.hechas}/{f.total}</Text>
            <Text>{'   '}</Text>
            {f.tasks.map((t, i) => (
              <Text key={t.etiqueta} color={COLOR_TASK[t.estado]}>
                {i > 0 ? '  ' : ''}
                {t.etiqueta} {GLIFO[t.estado]}
              </Text>
            ))}
          </Text>
        ))
      : []),
    ...(capas ? [<Text key="capas" wrap="truncate" color={v.gate === 'rojo' ? 'error' : 'claude'}>{capas}</Text>] : []),
  ]
  const filasAgentes = [
    ...(vivos.length === 0 ? [<Text key="ninguno" color="inactive">sin agentes activos</Text>] : []),
    ...vivos.map((a, i) => (
      <Text key={`${a.nombre}-${i}`} wrap="truncate">
        <Text color={a.editando ? 'claude' : 'inactive'}>{a.editando ? '✻ ' : '· '}</Text>
        <Text color={a.editando ? 'text' : 'inactive'}>{a.nombre.padEnd(anchoAgente(vivos))}</Text>
        <Text color="inactive">
          {a.editando
            ? `edita ${a.editando}`
            : a.ultimoEditado
              ? `últ. ${a.ultimoEditado.ruta}`
              : `idle ${Math.floor((ahora - a.ultimaActividad) / MINUTO)} min`}
        </Text>
      </Text>
    )),
  ]
  const piezasVeredicto = [
    veredicto('Gate', v.gate, COLOR_GATE[v.gate]),
    veredicto('thermos', v.thermos, COLOR_THERMOS[v.thermos]),
    veredicto('anti-slop', antiSlop, COLOR_ANTI_SLOP[antiSlop] ?? 'inactive'),
  ]
  const ilegible = !obs.ok && <Text color="error" bold>estado ilegible</Text>

  if (entrada && mapa && Raster) {
    // Con mapa: a la izquierda el Raster; a la derecha la columna compacta (lo largo se trunca).
    const filasVisibles = Math.max(entrada.filas - 6 - filasAvance.length, 1)
    const agentesVisibles =
      filasAgentes.length > filasVisibles
        ? [...filasAgentes.slice(0, filasVisibles - 1), <Text key="mas" color="inactive">{`y ${filasAgentes.length - filasVisibles + 1} más`}</Text>]
        : filasAgentes
    return (
      <Box flexDirection="column">
        {cabecera}
        {riel}
        {quePasa}
        {alertas}
        <Box flexDirection="row">
          <Raster key="mapa" columns={entrada.columnas} rows={entrada.filas} cells={mapa!.celdas} />
          <Box flexDirection="column" width={ancho} marginLeft={1}>
            {enCurso && (
              <Text color="inactive" wrap="truncate-start">
                {enCurso}
              </Text>
            )}
            {seccion('Avance', totalTasks)}
            {filasAvance}
            {seccion('Agentes', resumenAgentes)}
            {agentesVisibles}
            <Text wrap="truncate">{piezasVeredicto[0]}</Text>
            <Text wrap="truncate">{piezasVeredicto[1]}</Text>
            <Text wrap="truncate">{piezasVeredicto[2]}</Text>
            {ilegible}
          </Box>
        </Box>
      </Box>
    )
  }

  return (
    <Box flexDirection="column">
      {cabecera}
      {enCurso && (
        <Text color="inactive" wrap="truncate-start">
          {enCurso}
        </Text>
      )}
      <Text> </Text>
      {riel}
      {quePasa}
      {alertas}
      <Text> </Text>
      {seccion('Avance', totalTasks)}
      {filasAvance}
      <Text> </Text>
      {seccion('Agentes', resumenAgentes)}
      {filasAgentes}
      <Text> </Text>
      <Text wrap="truncate">
        {piezasVeredicto[0]}
        <Text color="subtle"> · </Text>
        {piezasVeredicto[1]}
        <Text color="subtle"> · </Text>
        {piezasVeredicto[2]}
        {!obs.ok && <Text color="error" bold> · estado ilegible</Text>}
      </Text>
    </Box>
  )
}
