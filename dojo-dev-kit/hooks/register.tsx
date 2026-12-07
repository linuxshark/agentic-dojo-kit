import { atom, read, update } from 'claude-code'
import type { HookFor, Register, Timer } from 'claude-code'

import { listoParaHuella, situacion } from './alertas'
import { leerObservado, nuevas } from './avisos'
import { PANE, abrir, pideMod, rutaDelPlan } from './encendido'
import { hayMovimiento, cuadro, porLeer, seleccion } from './mapa'
import type { EntradaCuadro } from './mapa'
import type { EstadoObservado } from './estado'
import {
  alIniciarAgente,
  alLlamarTool,
  alListarAgentes,
  alPedirPermiso,
  alResolverPermiso,
  alTerminarTool,
  modeloVacio,
  sembrarEditados,
} from './modelo'
import type { Modelo } from './modelo'
import { alAlcanceDelPlan, perfilDe, rutasDeGitStatus, rutasDelPlan } from './perfil'
import type { Perfil } from './perfil'
import { leerPlan } from './plan'
import type { PlanLeido } from './plan'
import { dibujar, reiniciarReloj } from './vista'
import type { Apariencia } from './vista'

type Ctx = Parameters<HookFor<'session.start'>>[0]

// La raíz del proyecto de la sesión: un `cd` del shell no la mueve (el cwd sí, y con él se perdía el plan).
// Sin raíz (tests sin sesión) queda el cwd; sin ninguno, `undefined`.
async function raizDe($: {
  session: { root: () => Promise<string>; cwd: () => Promise<string> }
}): Promise<string | undefined> {
  try {
    return await $.session.root()
  } catch {
    try {
      return await $.session.cwd()
    } catch {
      return undefined
    }
  }
}

// Única lectura de archivos del mod (estado, plan y perfiles): una ruta relativa cuelga de la raíz del proyecto.
// Un archivo que no se puede leer es `undefined`: «aún no hay estado» o «plan ilegible». `length` acota los bytes.
async function leerTexto($: Ctx, ruta: string, length?: number): Promise<string | undefined> {
  try {
    const cwd = ruta.startsWith('/') ? undefined : await raizDe($)
    const completa = cwd === undefined ? ruta : `${cwd.replace(/\/$/, '')}/${ruta}`
    const texto = await $.fs.read(completa, length === undefined ? { as: 'text' } : { as: 'text', length })

    return typeof texto === 'string' ? texto : undefined
  } catch {
    return undefined
  }
}

// Cambiar la etiqueta si cambia el valor: el motor rechaza lo que guardó una versión anterior.
export const activo = atom({ plugin: 'dojo-dev-kit', key: 'activo' } as const, false, {
  shape: 'activo-1',
})

// Lo que el mod observa de la sesión; los reductores puros viven en modelo.ts.
export const modelo = atom({ plugin: 'dojo-dev-kit', key: 'modelo' } as const, modeloVacio(), {
  shape: 'modelo-3',
})

// Último estado leído del archivo; `ok: false` es «estado ilegible» y guarda el último bueno.
export const estado = atom(
  { plugin: 'dojo-dev-kit', key: 'estado' } as const,
  { ok: true, valor: null } as EstadoObservado,
  { shape: 'estado-1' },
)

// Causas ya avisadas: sobreviven a una recarga, así no se vuelve a sonar lo ya avisado.
export const avisadas = atom({ plugin: 'dojo-dev-kit', key: 'avisadas' } as const, [] as string[], {
  shape: 'avisadas-1',
})

// Plan del paquete en curso, tomado del prompt que encendió el mod ('' si no se conoce: manda `estado.plan`).
export const plan = atom({ plugin: 'dojo-dev-kit', key: 'plan' } as const, '', { shape: 'plan-1' })

// El plan en curso, leído en cada tick (`null` si no se pudo leer); el dibujo lo toma de aquí.
export const leido = atom({ plugin: 'dojo-dev-kit', key: 'leido' } as const, null as PlanLeido | null, {
  shape: 'leido-1',
})

// Huella del árbol que consultó el último tick: `null` no se consultó, `''` se consultó sin resultado.
export const huella = atom({ plugin: 'dojo-dev-kit', key: 'huella' } as const, null as string | null, {
  shape: 'huella-1',
})

// Perfiles de los archivos del mapa (`null`: no se pudo leer); los lee el tick, el dibujo los toma de aquí.
export const perfiles = atom(
  { plugin: 'dojo-dev-kit', key: 'perfiles' } as const,
  {} as Record<string, Perfil | null>,
  { shape: 'perfiles-1' },
)

// Paleta y movimiento del mapa, aprendidos del tema y del entorno al iniciar y al encender.
export const apariencia = atom(
  { plugin: 'dojo-dev-kit', key: 'apariencia' } as const,
  { paleta: 'oscura', movimiento: true } as Apariencia,
  { shape: 'apariencia-1' },
)

// Rutas que nombra el plan en curso: entran al mapa aunque nadie las haya tocado.
export const delPlan = atom({ plugin: 'dojo-dev-kit', key: 'delPlan' } as const, [] as string[], {
  shape: 'delplan-1',
})

const PERIODO_MS = 2000
const ANIMACION_MS = 80
const MAX_BYTES_PERFIL = 64 * 1024
// Encender espera a git: si cuelga, no retiene el prompt más de esto.
const TIMEOUT_GIT_MS = 3000
const VIGENCIA_HUELLA_MS = 10_000
const COMANDO_HUELLA = ['node', 'scripts/estado.mjs', 'huella'] as const
const UMBRAL_POR_DEFECTO_MIN = 10
const ARCHIVO_RELATIVO = '.claude/estado-paquete.json'

// Con el mod apagado no se toca el modelo. El cwd falla en los tests sin sesión: queda la ruta absoluta.
async function observar($: Ctx, f: (m: Modelo, ahora: number) => Modelo) {
  if (!(await read($, activo))) return
  await update($, modelo, m => f(m, Date.now()))
}

// `ESTADO_PAQUETE` manda; si no, el archivo de la raíz del proyecto.
async function rutaDelEstado($: Ctx): Promise<string> {
  return (await $.env.get('ESTADO_PAQUETE')) || ARCHIVO_RELATIVO
}

function mismo(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

// La huella del árbol de ahora: `node scripts/estado.mjs huella` en la raíz del proyecto, cacheada 10 s
// (también el fallo) y compartida entre ticks que se solapan. `''` si el proceso falla o no hay huella.
let consulta: { en: number; huella: Promise<string> } | undefined

function consultarHuella($: Ctx, ahora: number): Promise<string> {
  if (consulta !== undefined && ahora - consulta.en < VIGENCIA_HUELLA_MS) return consulta.huella
  const huella = raizDe($)
    .then((cwd) => $.process.run([...COMANDO_HUELLA], { cwd, timeoutMs: VIGENCIA_HUELLA_MS }))
    .then((r) => (r.exitCode === 0 ? r.stdout.trim() : ''))
    .catch(() => '')
  consulta = { en: ahora, huella }

  return huella
}

// El plan en curso se lee aquí, no en el dibujo, y solo se escribe el atom si cambió.
async function guardarPlan($: Ctx, ruta: string | undefined) {
  const texto = ruta === undefined ? undefined : await leerTexto($, ruta)
  const siguiente = texto === undefined ? null : leerPlan(texto)
  if (!mismo(siguiente, await read($, leido))) await update($, leido, () => siguiente)
  const rutas = texto === undefined ? [] : rutasDelPlan(texto)
  if (!mismo(rutas, await read($, delPlan))) await update($, delPlan, () => rutas)
}

// Hora de la última lectura de cada perfil: un archivo se relee solo si se tocó después.
let leidoEn: Record<string, number> = {}

async function guardarPerfiles($: Ctx, m: Modelo, ahora: number) {
  const archivos = seleccion(m, await read($, delPlan))
  const pendientes = porLeer(archivos, m.toques, leidoEn)
  if (pendientes.length === 0) return
  const nuevos: Record<string, Perfil | null> = {}
  for (const ruta of pendientes) {
    // Se pide un byte de más para saber si se pasa del tope; con NUL o U+FFFD es un binario: contorno.
    const texto = await leerTexto($, ruta, MAX_BYTES_PERFIL + 1)
    const sinTextura = texto === undefined || texto.length > MAX_BYTES_PERFIL || /[\0\uFFFD]/.test(texto)
    nuevos[ruta] = sinTextura ? null : perfilDe(texto)
    leidoEn[ruta] = ahora
  }
  await update($, perfiles, (p) => ({ ...p, ...nuevos }))
}

// Tema claro u oscuro (config `theme`, si no `COLORFGBG`), sin color (`NO_COLOR`, `TERM=dumb`) y movimiento reducido.
async function aprenderApariencia($: Ctx) {
  try {
    const [config, sinColor, term, fondo, ajustes] = await Promise.all([
      $.config.list().catch(() => []),
      $.env.get('NO_COLOR'),
      $.env.get('TERM'),
      $.env.get('COLORFGBG'),
      $.settings.read().catch(() => ({}) as { prefersReducedMotion?: boolean }),
    ])
    const tema = String((config as { key: string; value: unknown }[]).find((f) => f.key === 'theme')?.value ?? '')
    const clara = /^light/.test(tema) || (!/^dark/.test(tema) && /;(7|15)$/.test(fondo ?? ''))
    const siguiente: Apariencia = {
      paleta: sinColor || term === 'dumb' ? 'ninguna' : clara ? 'clara' : 'oscura',
      movimiento: (ajustes as { prefersReducedMotion?: boolean }).prefersReducedMotion !== true,
    }
    if (!mismo(siguiente, await read($, apariencia))) await update($, apariencia, () => siguiente)
  } catch {
    // Sin datos del entorno queda la paleta oscura por defecto.
  }
}

// Lo ya cambiado al encender (`git status --porcelain` en la raíz) espera aquí hasta que el tick conozca las
// rutas del plan: solo entra lo que está a su alcance. Si git falla, nada.
let deGit: string[] | undefined

async function consultarGit($: Ctx) {
  try {
    const cwd = await raizDe($)
    const opciones = { cwd, timeoutMs: TIMEOUT_GIT_MS }
    const [estadoGit, prefijo] = await Promise.all([
      $.process.run(['git', 'status', '--porcelain', '-z', '--untracked-files=all'], opciones),
      $.process.run(['git', 'rev-parse', '--show-prefix'], opciones),
    ])
    deGit =
      estadoGit.exitCode === 0 && prefijo.exitCode === 0
        ? rutasDeGitStatus(estadoGit.stdout, prefijo.stdout.trim())
        : undefined
  } catch {
    deGit = undefined
  }
}

async function sembrarDesdeGit($: Ctx) {
  if (deGit === undefined) return
  const rutas = alAlcanceDelPlan(deGit, await read($, delPlan))
  deGit = undefined
  if (rutas.length > 0) await update($, modelo, (m) => sembrarEditados(m, rutas))
}

// Al encender: entorno, siembra y apertura (con filas para el mapa si la sesión dibuja en terminal).
async function encender($: Ctx) {
  await aprenderApariencia($)
  await consultarGit($)
  const surfaces = await Promise.resolve($.session.surfaces()).catch(() => [] as string[])
  const conMapa = (surfaces as string[]).includes('terminal') && (await read($, apariencia)).paleta !== 'ninguna'
  await abrir($, conMapa)
}

// Animación del mapa: repinta el Raster con `$.ui.blit` mientras haya movimiento; un cuadro más al
// terminar borra el último destello. Un `deny` (desmontado, otro tamaño) la detiene: la rearma el próximo render.
let entradaMapa: EntradaCuadro | undefined
let animacion: Timer | undefined

function pararAnimacion() {
  animacion?.cancel()
  animacion = undefined
}

function animar($: Ctx) {
  if (animacion !== undefined || entradaMapa === undefined) return
  let ultimo = true
  const propia = $.clock.every(ANIMACION_MS, async () => {
    const entrada = entradaMapa
    if (entrada === undefined || animacion !== propia) return pararAnimacion()
    const ahora = Date.now()
    const mueve = hayMovimiento(entrada, ahora)
    if (!mueve && !ultimo) return pararAnimacion()
    ultimo = mueve
    try {
      const r = await $.ui.blit({ requestId: PANE, key: 'mapa', cells: cuadro(entrada, ahora) })
      if ('deny' in r && r.deny !== undefined && animacion === propia) pararAnimacion()
    } catch {
      // Un cuadro que lanza o un blit que falla detiene la animación; el panel sigue.
      if (animacion === propia) pararAnimacion()
    }
  })
  animacion = propia
}

// Un tick: lee el archivo y el plan, refresca los agentes y avisa de las causas nuevas. `false` si el mod está apagado.
async function tick($: Ctx, push: boolean, umbralMin: number): Promise<boolean> {
  if (!(await read($, activo))) return false
  const ahora = Date.now()

  const previo = await read($, estado)
  const obs = leerObservado(await leerTexto($, await rutaDelEstado($)), previo)
  if (!mismo(obs, previo)) await update($, estado, () => obs)

  try {
    const agentes = await $.agent.list()
    const antes = await read($, modelo)
    if (!mismo(antes, alListarAgentes(antes, agentes, ahora)))
      await update($, modelo, m => alListarAgentes(m, agentes, ahora))
  } catch {
    // Sin lista de agentes se conserva lo observado; el siguiente tick reintenta.
  }

  const [m, planEnCurso] = [await read($, modelo), await read($, plan)]
  let s = situacion(m, obs, planEnCurso, ahora, umbralMin)
  await guardarPlan($, s.enCurso)
  await sembrarDesdeGit($)
  await guardarPerfiles($, await read($, modelo), ahora)

  // La huella se pide solo cuando lo demás del commit ya se cumple.
  let consultada: string | undefined
  if (listoParaHuella(s.valor, s.veredictos)) {
    consultada = await consultarHuella($, ahora)
    s = situacion(m, obs, planEnCurso, ahora, umbralMin, consultada)
  }
  if ((consultada ?? null) !== (await read($, huella))) await update($, huella, () => consultada ?? null)

  const previas = await read($, avisadas)
  const { avisar, avisadas: siguientes } = nuevas(s.alertas, previas)
  if (!mismo(siguientes, previas)) await update($, avisadas, () => siguientes)

  for (const a of avisar) {
    $.ui.toast(a.texto)
    if (push && a.push) await $.ui.notify(a.texto, { title: 'Paquete', key: a.causa }).catch(() => undefined)
  }
  if (avisar.length > 0) await $.audio.play({ asset: 'assets/aviso.wav' }).catch(() => undefined)

  return true
}

// Los timers no sobreviven a una recarga: session.start vuelve a armarlo si `activo` ya era true.
let timer: Timer | undefined

function detener() {
  timer?.cancel()
  timer = undefined
  consulta = undefined
  pararAnimacion()
  entradaMapa = undefined
}

function arrancar($: Ctx, push: boolean, umbralMin: number) {
  if (timer !== undefined) return
  const propio = $.clock.every(PERIODO_MS, async () => {
    // Un tick que termina tras un /panel off + on no puede cancelar al timer nuevo.
    if (!(await tick($, push, umbralMin)) && timer === propio) detener()
  })
  timer = propio
}

export const register: Register = (on, options) => {
  const push = options.push === true
  const umbralMin =
    typeof options.umbralInactividadMin === 'number' ? options.umbralInactividadMin : UMBRAL_POR_DEFECTO_MIN

  on('session.start', async ($, e, next) => {
    consulta = undefined
    leidoEn = {}
    await aprenderApariencia($)
    await $.command.register({
      name: 'panel',
      description: 'Enciende o apaga el panel del paquete: /panel on | off',
    })
    if (await read($, activo)) arrancar($, push, umbralMin)

    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    if (pideMod(e.text)) {
      await update($, activo, () => true)
      const ruta = rutaDelPlan(e.text, await raizDe($))
      if (ruta !== undefined) await update($, plan, () => ruta)
      arrancar($, push, umbralMin)
      await encender($)
    }

    return next(e)
  })

  on('command.run', { command: 'panel' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === 'on') {
      await update($, activo, () => true)
      arrancar($, push, umbralMin)
      await encender($)

      return { text: 'Panel encendido.' }
    }
    if (arg === 'off') {
      await update($, activo, () => false)
      detener()
      // Lo que esperaba una respuesta tuya ya no se vigila: un permiso viejo no debe volver al encender.
      await update($, modelo, m =>
        Object.keys(m.permisos).length + Object.keys(m.preguntas).length === 0
          ? m
          : { ...m, permisos: {}, preguntas: {} },
      )

      return { text: 'Panel apagado.' }
    }

    return { text: 'Uso: /panel on | off' }
  })

  on('tool.check', async ($, e, next) => {
    const r = await next(e)
    const id = e.tool_use_id
    if (id === undefined) return r
    if (r.decision === 'ask') {
      await observar($, (m, ahora) =>
        alPedirPermiso(m, { toolUseId: id, agenteId: e.agentId, tool: e.tool, input: e.input, ahora }),
      )
    } else if (r.decision === 'deny') {
      await observar($, m => alResolverPermiso(m, id))
    }

    return r
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    if (!(await read($, activo))) return next(e)
    const cwd = await raizDe($)
    await observar($, (m, ahora) =>
      alLlamarTool(m, { toolUseId: e.tool_use_id, agenteId: e.agentId, tool: e.tool, input: e, ahora, cwd }),
    )
    const ran = await next(e)
    // El tool.check corre dentro de next: el permiso se limpia al volver, corra o se niegue el tool.
    // Con deny `ran.result` es undefined: alTerminarTool solo suelta preguntas y `editando`.
    await observar($, m =>
      alTerminarTool(alResolverPermiso(m, e.tool_use_id), {
        toolUseId: e.tool_use_id,
        agenteId: e.agentId,
        tool: e.tool,
        input: e,
        result: ran.result,
      }),
    )

    return ran
  }).catch(($, e, next) => next(e))

  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    if (r.deny === undefined && r.agentId !== undefined) {
      const id = r.agentId
      await observar($, (m, ahora) =>
        alIniciarAgente(m, { id, nombre: e.name ?? e.description, tipo: e.subagentType, ahora }),
      )
    }

    return r
  }).catch(($, e, next) => next(e))

  // Apagado, el dibujo es del motor. Los atoms se leen aquí y `dibujar` recibe los valores.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if (!(await read($, activo))) {
      reiniciarReloj()

      return next(e)
    }
    const visto = {
      modelo: await read($, modelo),
      estado: await read($, estado),
      plan: await read($, plan),
      leido: await read($, leido),
      huella: await read($, huella),
      perfiles: await read($, perfiles),
      apariencia: await read($, apariencia),
      delPlan: await read($, delPlan),
    }

    return dibujar($, e, visto, umbralMin, (entrada) => {
      entradaMapa = entrada
      if (entrada === undefined) pararAnimacion()
      else if (hayMovimiento(entrada, Date.now())) animar($)
    })
  })
}
