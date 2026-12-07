import type { AgentInfo, AgentStatus } from 'claude-code'

export type Agente = {
  nombre: string
  tipo: string
  estado: AgentStatus
  ultimaActividad: number
  editando?: string
  // El último archivo que editó: el mapa pone ahí su etiqueta mientras siga activo.
  ultimoEditado?: { ruta: string; en: number }
}

// `revisada` solo la produce el respaldo: QA terminó y no se sabe si aprobó (nunca cuenta como hecha).
export type EstadoTask = 'pending' | 'in_progress' | 'revisada' | 'completed'

export type TaskObservada = {
  id: string
  titulo: string
  n?: number
  estado: EstadoTask
  reaperturas: number
}

export type Modelo = {
  agentes: Record<string, Agente>
  tasks: Record<string, TaskObservada>
  permisos: Record<string, { agenteId?: string; tool: string; detalle?: string; desde: number }>
  preguntas: Record<string, { agenteId?: string; desde: number }>
  ultimaEdicion?: number
  editados: string[]
  // Ruta relativa → hora del último Edit/Write/Read: los destellos del mapa.
  toques: Record<string, number>
}

export function modeloVacio(): Modelo {
  return { agentes: {}, tasks: {}, permisos: {}, preguntas: {}, editados: [], toques: {} }
}

function sinClave<V>(mapa: Record<string, V>, clave: string): Record<string, V> {
  const { [clave]: _quitada, ...resto } = mapa
  return resto
}

function relativa(ruta: string, cwd?: string): string {
  if (!cwd) return ruta
  const base = cwd.endsWith('/') ? cwd : `${cwd}/`
  return ruta.startsWith(base) ? ruta.slice(base.length) : ruta
}

function numeroDeTask(subject: string): number | undefined {
  const m = subject.match(/^T(\d+)\b/)
  return m ? Number(m[1]) : undefined
}

function tocar(m: Modelo, agenteId: string | undefined, ahora: number): Modelo {
  const a = agenteId ? m.agentes[agenteId] : undefined
  return a ? { ...m, agentes: { ...m.agentes, [agenteId as string]: { ...a, ultimaActividad: ahora } } } : m
}

const LARGO_DETALLE = 40

// Qué pide el permiso, en pocas palabras: la primera línea del comando o el nombre del archivo.
export function detalleDe(tool: string, input: unknown): string | undefined {
  if (typeof input !== 'object' || input === null) return undefined
  const i = input as { command?: unknown; file_path?: unknown }
  if (tool === 'Bash' && typeof i.command === 'string') {
    const linea = i.command.split('\n').map((l) => l.trim()).find((l) => l !== '') ?? ''
    return linea.length > LARGO_DETALLE ? `${linea.slice(0, LARGO_DETALLE - 1)}…` : linea
  }
  if (typeof i.file_path === 'string') return i.file_path.split('/').at(-1)
  return undefined
}

export function alPedirPermiso(
  m: Modelo,
  p: { toolUseId: string; agenteId?: string; tool: string; input?: unknown; ahora: number },
): Modelo {
  const detalle = detalleDe(p.tool, p.input)
  return {
    ...m,
    permisos: {
      ...m.permisos,
      [p.toolUseId]: { agenteId: p.agenteId, tool: p.tool, ...(detalle ? { detalle } : {}), desde: p.ahora },
    },
  }
}

// Corre el tool o se niega: la alerta 1 se va en ambos casos.
export function alResolverPermiso(m: Modelo, toolUseId: string): Modelo {
  return toolUseId in m.permisos ? { ...m, permisos: sinClave(m.permisos, toolUseId) } : m
}

type Llamada = {
  toolUseId: string
  agenteId?: string
  tool: string
  input: unknown
  ahora: number
  cwd?: string
}

function rutaDe(input: unknown): string | undefined {
  const ruta = (input as { file_path?: unknown } | null)?.file_path
  return typeof ruta === 'string' ? ruta : undefined
}

export function alLlamarTool(m: Modelo, c: Llamada): Modelo {
  let s = tocar(alResolverPermiso(m, c.toolUseId), c.agenteId, c.ahora)

  if (c.tool === 'AskUserQuestion') {
    return { ...s, preguntas: { ...s.preguntas, [c.toolUseId]: { agenteId: c.agenteId, desde: c.ahora } } }
  }

  if (c.tool === 'Read') {
    const ruta = rutaDe(c.input)
    return ruta === undefined ? s : { ...s, toques: { ...s.toques, [relativa(ruta, c.cwd)]: c.ahora } }
  }

  if (c.tool === 'Edit' || c.tool === 'Write') {
    const ruta = rutaDe(c.input)
    if (ruta === undefined) return s
    const rel = relativa(ruta, c.cwd)
    const a = c.agenteId ? s.agentes[c.agenteId] : undefined
    if (a && c.agenteId)
      s = { ...s, agentes: { ...s.agentes, [c.agenteId]: { ...a, editando: rel, ultimoEditado: { ruta: rel, en: c.ahora } } } }
    return {
      ...s,
      toques: { ...s.toques, [rel]: c.ahora },
      ultimaEdicion: c.ahora,
      editados: s.editados.includes(rel) ? s.editados : [...s.editados, rel],
    }
  }

  return s
}

type Termino = {
  toolUseId: string
  agenteId?: string
  tool: string
  input: unknown
  result: unknown
}

const ESTADOS: readonly string[] = ['pending', 'in_progress', 'completed']

export function alTerminarTool(m: Modelo, t: Termino): Modelo {
  if (t.tool === 'AskUserQuestion') {
    return t.toolUseId in m.preguntas ? { ...m, preguntas: sinClave(m.preguntas, t.toolUseId) } : m
  }

  if (t.tool === 'Edit' || t.tool === 'Write') {
    const a = t.agenteId ? m.agentes[t.agenteId] : undefined
    if (!a || !t.agenteId || a.editando === undefined) return m
    const { editando: _fin, ...resto } = a
    return { ...m, agentes: { ...m.agentes, [t.agenteId]: resto } }
  }

  if (t.tool === 'TaskCreate') {
    const id = (t.result as { task?: { id?: unknown } } | null)?.task?.id
    const subject = (t.input as { subject?: unknown } | null)?.subject
    if (typeof id !== 'string') return m
    const titulo = typeof subject === 'string' ? subject : ''
    const task: TaskObservada = { id, titulo, n: numeroDeTask(titulo), estado: 'pending', reaperturas: 0 }
    return { ...m, tasks: { ...m.tasks, [id]: task } }
  }

  if (t.tool === 'TaskUpdate') {
    const id = (t.input as { taskId?: unknown } | null)?.taskId
    const previa = typeof id === 'string' ? m.tasks[id] : undefined
    if (typeof id !== 'string' || !previa) return m
    const nuevo = (t.input as { status?: unknown }).status
    if (nuevo === 'deleted') return { ...m, tasks: sinClave(m.tasks, id) }
    const cambio = (t.result as { statusChange?: { from: string; to: string } } | null)?.statusChange
    const reabre = cambio?.from === 'completed' && cambio.to !== 'completed'
    const destino = cambio?.to ?? (typeof nuevo === 'string' ? nuevo : undefined)
    const siguiente: TaskObservada = {
      ...previa,
      estado: destino !== undefined && ESTADOS.includes(destino) ? (destino as EstadoTask) : previa.estado,
      reaperturas: previa.reaperturas + (reabre ? 1 : 0),
    }
    return { ...m, tasks: { ...m.tasks, [id]: siguiente } }
  }

  return m
}

// Un agente recién lanzado (`agent.spawn`), antes de que el timer lo lea de `$.agent.list()`.
export function alIniciarAgente(
  m: Modelo,
  a: { id: string; nombre: string; tipo: string; ahora: number },
): Modelo {
  if (a.id in m.agentes) return m
  const nuevo: Agente = { nombre: a.nombre, tipo: a.tipo, estado: 'running', ultimaActividad: a.ahora }
  return { ...m, agentes: { ...m.agentes, [a.id]: nuevo } }
}

const PREFIJO_PLUGIN = 'dojo-dev-kit:'

/** Los agentes de un plugin llegan como `dojo-dev-kit:<agente>`: se muestra solo `<agente>`. */
export function sinPrefijo(nombre: string): string {
  return nombre.startsWith(PREFIJO_PLUGIN) ? nombre.slice(PREFIJO_PLUGIN.length) : nombre
}

// Un agente cambia de estado solo si `$.agent.list()` lo dice; ahí se reinicia su inactividad.
export function alListarAgentes(m: Modelo, agentes: AgentInfo[], ahora: number): Modelo {
  const siguientes: Record<string, Agente> = {}
  for (const info of agentes) {
    const previo = m.agentes[info.id]
    const igual = previo !== undefined && previo.estado === info.status
    siguientes[info.id] = {
      nombre: sinPrefijo(info.name ?? info.description),
      tipo: info.type,
      estado: info.status,
      ultimaActividad: igual ? previo.ultimaActividad : ahora,
      ...(previo?.editando !== undefined ? { editando: previo.editando } : {}),
      ...(previo?.ultimoEditado !== undefined ? { ultimoEditado: previo.ultimoEditado } : {}),
    }
  }
  return { ...m, agentes: siguientes }
}


// «frontend-t3», «qa_t12»: el número de task al final del nombre. «t2b» o «qa» a secas no cuentan.
const TASK_DEL_AGENTE = /(?:^|[-_ ])t(\d+)$/i
const ES_QA = /^qa(?:[-_ ]|$)/i
const ACTIVOS: readonly string[] = ['pending', 'running', 'waiting']

// Respaldo del avance cuando el lead no usó TaskCreate: cada número `t<N>` en el nombre de un agente es la
// task N. Nunca se deduce «hecha»: QA pudo rechazarla. Con un agente activo de la task, en curso; si solo
// queda su QA terminado, `revisada` (veredicto desconocido). Una task observada con TaskCreate manda siempre.
export function conRespaldo(m: Modelo): Modelo {
  const observadas = new Set(Object.values(m.tasks).map((t) => t.n).filter((n) => n !== undefined))
  // Por número: si algún agente de la task sigue activo, y si algún QA suyo ya terminó.
  const vistas = new Map<number, { activo: boolean; qaTerminado: boolean }>()
  for (const a of Object.values(m.agentes)) {
    const r = a.nombre.match(TASK_DEL_AGENTE)
    if (!r) continue
    const n = Number(r[1])
    if (observadas.has(n)) continue
    const v = vistas.get(n) ?? { activo: false, qaTerminado: false }
    const activo = ACTIVOS.includes(a.estado)
    vistas.set(n, { activo: v.activo || activo, qaTerminado: v.qaTerminado || (!activo && ES_QA.test(a.nombre)) })
  }
  const deducidas = new Map<number, EstadoTask>(
    [...vistas].map(([n, v]) => [n, !v.activo && v.qaTerminado ? 'revisada' : 'in_progress']),
  )
  if (deducidas.size === 0) return m
  const tasks = { ...m.tasks }
  for (const [n, estado] of deducidas)
    tasks[`agente:t${n}`] = { id: `agente:t${n}`, titulo: `T${n}`, n, estado, reaperturas: 0 }
  return { ...m, tasks }
}

// Lo que ya estaba cambiado al encender (`git status`): entra al mapa sin destellar.
export function sembrarEditados(m: Modelo, rutas: string[]): Modelo {
  const nuevas = [...new Set(rutas)].filter((r) => !m.editados.includes(r))
  return nuevas.length === 0 ? m : { ...m, editados: [...m.editados, ...nuevas] }
}
