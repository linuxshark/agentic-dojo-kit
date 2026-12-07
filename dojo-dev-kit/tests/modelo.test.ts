import { expect, mock, test } from 'claude-code/testing'

import {
  alIniciarAgente,
  alLlamarTool,
  alListarAgentes,
  alPedirPermiso,
  detalleDe,
  alResolverPermiso,
  alTerminarTool,
  conRespaldo,
  modeloVacio,
  sembrarEditados,
  sinPrefijo,
} from '../hooks/modelo'

const creada = (m: ReturnType<typeof modeloVacio>, id: string, subject: string) =>
  alTerminarTool(m, {
    toolUseId: `c${id}`,
    tool: 'TaskCreate',
    input: { subject, description: 'x' },
    result: { task: { id, subject } },
  })

const actualizada = (m: ReturnType<typeof modeloVacio>, taskId: string, from: string, to: string) =>
  alTerminarTool(m, {
    toolUseId: `u${taskId}${from}${to}`,
    tool: 'TaskUpdate',
    input: { taskId, status: to },
    result: { success: true, taskId, updatedFields: ['status'], statusChange: { from, to } },
  })

test('un permiso pendiente se registra y se va al resolverse', () => {
  const m = alPedirPermiso(modeloVacio(), { toolUseId: 'tu1', agenteId: 'a1', tool: 'Bash', ahora: 10 })
  expect(m.permisos['tu1']).toEqual({ agenteId: 'a1', tool: 'Bash', desde: 10 })
  expect(alResolverPermiso(m, 'tu1').permisos['tu1']).toBeUndefined()
})

test('detalleDe: Bash da la primera línea del comando recortada', () => {
  expect(detalleDe('Bash', { command: 'npm test\nmás' })).toBe('npm test')
  const largo = detalleDe('Bash', { command: 'x'.repeat(60) })!
  expect(largo.length).toBe(40)
  expect(largo.endsWith('…')).toBe(true)
})

test('detalleDe: Bash salta las líneas vacías del principio', () => {
  expect(detalleDe('Bash', { command: '\n  rm -rf x\nmás' })).toBe('rm -rf x')
})

test('detalleDe: Edit da el nombre del archivo; sin input, undefined', () => {
  expect(detalleDe('Edit', { file_path: '/a/b/c.ts' })).toBe('c.ts')
  expect(detalleDe('Bash', undefined)).toBeUndefined()
})

test('alPedirPermiso guarda el detalle', () => {
  const m = alPedirPermiso(modeloVacio(), { toolUseId: 'tu1', tool: 'Bash', input: { command: 'ls' }, ahora: 10 })
  expect(m.permisos['tu1']?.detalle).toBe('ls')
})

test('el tool.call con el mismo tool_use_id limpia el permiso', () => {
  const m = alPedirPermiso(modeloVacio(), { toolUseId: 'tu1', tool: 'Bash', ahora: 10 })
  const r = alLlamarTool(m, { toolUseId: 'tu1', tool: 'Bash', input: { command: 'ls' }, ahora: 11 })
  expect(r.permisos).toEqual({})
})

test('no muta el modelo que recibe', () => {
  const m = modeloVacio()
  alPedirPermiso(m, { toolUseId: 'tu1', tool: 'Bash', ahora: 1 })
  expect(m.permisos).toEqual({})
})

test('AskUserQuestion en curso es una pregunta y termina al volver', () => {
  const m = alLlamarTool(modeloVacio(), { toolUseId: 'q1', agenteId: 'a1', tool: 'AskUserQuestion', input: {}, ahora: 5 })
  expect(m.preguntas['q1']).toEqual({ agenteId: 'a1', desde: 5 })
  const fin = alTerminarTool(m, { toolUseId: 'q1', tool: 'AskUserQuestion', input: {}, result: {} })
  expect(fin.preguntas).toEqual({})
})

test('TaskCreate con T<N> en el subject fija n; sin él, n es undefined', () => {
  let m = creada(modeloVacio(), '7', 'T3 — barra de avance')
  m = creada(m, '8', 'arreglar algo')
  expect(m.tasks['7']?.n).toBe(3)
  expect(m.tasks['7']?.estado).toBe('pending')
  expect(m.tasks['8']?.n).toBeUndefined()
})

test('TaskUpdate completed→in_progress dos veces suma dos reaperturas', () => {
  let m = creada(modeloVacio(), '7', 'T3 — x')
  m = actualizada(m, '7', 'pending', 'completed')
  m = actualizada(m, '7', 'completed', 'in_progress')
  m = actualizada(m, '7', 'in_progress', 'completed')
  m = actualizada(m, '7', 'completed', 'in_progress')
  expect(m.tasks['7']?.reaperturas).toBe(2)
  expect(m.tasks['7']?.estado).toBe('in_progress')
})

test('Edit registra ruta relativa al cwd, última edición y agente editando', () => {
  let m = alListarAgentes(modeloVacio(), [{ id: 'a1', description: 'x', type: 'Backend', status: 'running', kind: 'local_agent' } as never], 1)
  m = alLlamarTool(m, {
    toolUseId: 'e1',
    agenteId: 'a1',
    tool: 'Edit',
    input: { file_path: '/repo/backend/src/x.ts' },
    ahora: 9,
    cwd: '/repo',
  })
  expect(m.editados).toContain('backend/src/x.ts')
  expect(m.ultimaEdicion).toBe(9)
  expect(m.agentes['a1']?.editando).toBe('backend/src/x.ts')
  m = alTerminarTool(m, { toolUseId: 'e1', agenteId: 'a1', tool: 'Edit', input: {}, result: {} })
  expect(m.agentes['a1']?.editando).toBeUndefined()
})

test('alListarAgentes conserva la actividad si el estado no cambió', () => {
  const info = { id: 'a1', name: 'be', description: 'd', type: 'Backend', status: 'running', kind: 'local_agent' } as never
  let m = alListarAgentes(modeloVacio(), [info], 100)
  m = alListarAgentes(m, [info], 500)
  expect(m.agentes['a1']?.ultimaActividad).toBe(100)
  m = alListarAgentes(m, [{ ...(info as object), status: 'idle' } as never], 900)
  expect(m.agentes['a1']).toMatchObject({ nombre: 'be', tipo: 'Backend', estado: 'idle', ultimaActividad: 900 })
})

test('alListarAgentes quita el prefijo del plugin del nombre', () => {
  const info = { id: 'a1', name: 'dojo-dev-kit:backend', type: 'dojo-dev-kit:backend', status: 'running' } as never
  const m = alListarAgentes(modeloVacio(), [info], 1)
  expect(m.agentes['a1']?.nombre).toBe('backend')
})

test('sinPrefijo deja intacto un nombre sin prefijo', () => {
  expect(sinPrefijo('qa')).toBe('qa')
  expect(sinPrefijo('dojo-dev-kit:qa')).toBe('qa')
})

// --- cableado en el motor ---------------------------------------------------

const ORIGEN = { kind: 'composer' } as const
const INICIO = { cwd: '/repo', surface: 'desktop', isInteractive: true } as const

function observar(on: any, decision: 'ask' | 'deny' | 'allow' | (() => string), llamada?: ($: any, e: any) => unknown) {
  const modelos: any[] = []
  const activos: unknown[] = []
  on('state.set', async (_: unknown, e: any, next: any) => {
    if (e.key === 'modelo') modelos.push(e.value?.value ?? e.value)
    if (e.key === 'activo') activos.push(e.value?.value ?? e.value)
    return next(e)
  })
  on('command.register', () => ({ value: { command: 'panel' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('prompt.submit', (_: unknown, e: any) => ({ text: e.text }))
  on('tool.check', () => ({ decision: typeof decision === 'function' ? decision() : decision }))
  on('tool.call', llamada ?? (() => ({ result: { stdout: '' }, text: '' })))
  on('agent.spawn', () => ({ model: 'm', agentId: 'a9' }))
  return { ultimo: () => modelos.at(-1), total: () => modelos.length, todos: () => modelos }
}

test('tool.check en ask registra el permiso; un check posterior en deny lo limpia', async ($, on) => {
  let decision: 'ask' | 'deny' = 'ask'
  const o = observar(on, () => decision)
  await $.session.start(INICIO)
  await $.prompt.submit({ text: 'hola con el mod', wait: false, origin: ORIGEN })

  await $.tool.check({ tool: 'Bash', input: { command: 'ls' }, tool_use_id: 'tu9' } as never)
  expect(o.ultimo().permisos['tu9']).toBeDefined()

  decision = 'deny'
  await $.tool.check({ tool: 'Bash', input: { command: 'ls' }, tool_use_id: 'tu9' } as never)
  expect(o.ultimo().permisos['tu9']).toBeUndefined()
})

test('un tool.call de Edit queda en editados', async ($, on) => {
  const o = observar(on, 'allow')
  await $.session.start(INICIO)
  await $.prompt.submit({ text: 'hola con el mod', wait: false, origin: ORIGEN })

  await $.tool.call({ tool: 'Edit', file_path: '/repo/backend/src/x.ts', old_string: 'a', new_string: 'b' } as never)
  expect(o.ultimo().editados.some((r: string) => r.endsWith('backend/src/x.ts'))).toBe(true)
  expect(o.ultimo().ultimaEdicion).toBeGreaterThan(0)
})

test('con el mod apagado los hooks no tocan el modelo', async ($, on) => {
  const o = observar(on, 'ask')
  await $.session.start(INICIO)

  await $.tool.check({ tool: 'Bash', input: {}, tool_use_id: 'tu7' } as never)
  await $.tool.call({ tool: 'Bash', tool_use_id: 'tu7', command: 'ls' } as never)
  expect(o.total()).toBe(0)
})

// El check corre DENTRO del tool.call (como en el motor): lo hace el tool.call más interno con el id que llega.
for (const [nombre, respuesta] of [
  ['resultado OK', { result: { stdout: '' }, text: '' }],
  ['isError (la persona niega)', { result: { stdout: '' }, text: '', isError: true }],
] as const) {
  test(`permiso ask dentro del tool.call se limpia al volver: ${nombre}`, async ($, on) => {
    const o = observar(on, 'ask', async ($i: any, e: any) => {
      await $i.tool.check({ tool: e.tool, input: e, tool_use_id: e.tool_use_id })
      return respuesta
    })
    await $.session.start(INICIO)
    await $.prompt.submit({ text: 'hola con el mod', wait: false, origin: ORIGEN })

    await $.tool.call({ tool: 'Bash', command: 'ls' } as never)
    const visto = o.todos().some((m: any) => Object.keys(m.permisos).length > 0)
    expect(visto).toBe(true)
    expect(o.ultimo().permisos).toEqual({})
  })
}

test('AskUserQuestion denegada no deja la pregunta colgada', async ($, on) => {
  const o = observar(on, 'allow', () => ({ deny: 'no' }))
  await $.session.start(INICIO)
  await $.prompt.submit({ text: 'hola con el mod', wait: false, origin: ORIGEN })

  await $.tool.call({ tool: 'AskUserQuestion', questions: [] } as never)
  expect(o.todos().some((m: any) => Object.keys(m.preguntas).length > 0)).toBe(true)
  expect(o.ultimo().preguntas).toEqual({})
})

test('alIniciarAgente agrega un agente running y no pisa uno existente', () => {
  const m = alIniciarAgente(modeloVacio(), { id: 'a1', nombre: 'be', tipo: 'Backend', ahora: 5 })
  expect(m.agentes['a1']).toEqual({ nombre: 'be', tipo: 'Backend', estado: 'running', ultimaActividad: 5 })
  expect(alIniciarAgente(m, { id: 'a1', nombre: 'otro', tipo: 'X', ahora: 9 })).toBe(m)
})

test('agent.spawn registra el agente lanzado', async ($, on) => {
  const o = observar(on, 'allow')
  await $.session.start(INICIO)
  await $.prompt.submit({ text: 'hola con el mod', wait: false, origin: ORIGEN })

  await $.agent.spawn({ prompt: 'p', description: 'd', subagentType: 'Backend', name: 'be' } as never)
  expect(o.ultimo().agentes['a9']).toMatchObject({ nombre: 'be', tipo: 'Backend', estado: 'running' })
})

test('/panel off limpia permisos y preguntas pendientes, y deja lo demás', async ($, on) => {
  let suelta: (() => void) | undefined
  mock.clock(on)
  let consultas = 0
  const o = observar(on, () => (consultas++ === 0 ? 'ask' : 'allow'), async () => {
    await new Promise<void>((r) => (suelta = r))

    return { result: { stdout: '' }, text: '' }
  })
  await $.session.start(INICIO)
  await $.prompt.submit({ text: 'hola con el mod', wait: false, origin: ORIGEN })

  await $.tool.check({ tool: 'Bash', input: { command: 'ls' }, tool_use_id: 'tu1' } as never)
  const pregunta = $.tool.call({ tool: 'AskUserQuestion', tool_use_id: 'tq1' } as never)
  await new Promise((r) => setTimeout(r, 20))
  expect(Object.keys(o.ultimo().permisos)).toEqual(['tu1'])
  expect(Object.keys(o.ultimo().preguntas)).toEqual(['tq1'])

  await $.command.run({
    command: 'panel',
    args: 'off',
    origin: ORIGEN,
    presentation: { isFullscreen: false, columns: 80 },
  })
  expect(o.ultimo().permisos).toEqual({})
  expect(o.ultimo().preguntas).toEqual({})

  suelta?.()
  await pregunta
})

// Respaldo: el lead lanzó agentes `<rol>-t<N>` sin TaskCreate; el avance sale de sus nombres.
const conAgentes = (agentes: Record<string, { nombre: string; estado: string }>) => {
  const m = modeloVacio()
  for (const [id, a] of Object.entries(agentes))
    m.agentes[id] = { nombre: a.nombre, tipo: 'x', estado: a.estado as any, ultimaActividad: 0 }
  return m
}

test('conRespaldo: nunca deduce hecha; QA terminado es «revisada» y un agente activo manda «en curso»', () => {
  const m = conAgentes({
    a1: { nombre: 'frontend-t1', estado: 'idle' },
    a2: { nombre: 'qa-t1', estado: 'idle' },
    a3: { nombre: 'frontend-t2', estado: 'idle' },
    a4: { nombre: 'qa-t2', estado: 'running' },
    a5: { nombre: 'backend-t3', estado: 'running' },
    // T4: QA terminó y rechazó; el implementador vuelve a trabajar.
    a6: { nombre: 'qa-t4', estado: 'idle' },
    a7: { nombre: 'frontend-t4', estado: 'running' },
  })
  const estados = Object.fromEntries(Object.values(conRespaldo(m).tasks).map((t) => [t.n, t.estado]))
  expect(estados).toEqual({ 1: 'revisada', 2: 'in_progress', 3: 'in_progress', 4: 'in_progress' })
})

test('conRespaldo: una task observada con TaskCreate manda sobre el nombre del agente', () => {
  let m = conAgentes({ a1: { nombre: 'qa-t1', estado: 'idle' } })
  m = creada(m, '9', 'T1 — algo')
  const tasks = Object.values(conRespaldo(m).tasks)
  expect(tasks.length).toBe(1)
  expect(tasks[0]).toMatchObject({ id: '9', n: 1, estado: 'pending' })
})

test('conRespaldo: nombres sin «-t<N>» final (t2b, qa) no inventan tasks', () => {
  const m = conAgentes({
    a1: { nombre: 'frontend-t2b', estado: 'running' },
    a2: { nombre: 'qa', estado: 'idle' },
    a3: { nombre: 'artista', estado: 'running' },
  })
  expect(conRespaldo(m).tasks).toEqual({})
})

test('Edit deja «último editado» del agente y un toque; sobreviven al terminar y al listar', () => {
  const info = { id: 'a1', name: 'frontend-t1', type: 'Frontend', status: 'running' } as never
  let m = alListarAgentes(modeloVacio(), [info], 1)
  m = alLlamarTool(m, { toolUseId: 'e1', agenteId: 'a1', tool: 'Edit', input: { file_path: '/repo/src/x.ts' }, ahora: 9, cwd: '/repo' })
  m = alTerminarTool(m, { toolUseId: 'e1', agenteId: 'a1', tool: 'Edit', input: {}, result: {} })
  expect(m.agentes['a1']?.ultimoEditado).toEqual({ ruta: 'src/x.ts', en: 9 })
  expect(m.agentes['a1']?.editando).toBeUndefined()
  expect(m.toques['src/x.ts']).toBe(9)
  m = alListarAgentes(m, [{ ...(info as object), status: 'idle' } as never], 20)
  expect(m.agentes['a1']?.ultimoEditado).toEqual({ ruta: 'src/x.ts', en: 9 })
})

test('Read deja un toque sin sumar a editados', () => {
  const m = alLlamarTool(modeloVacio(), { toolUseId: 'r1', tool: 'Read', input: { file_path: '/repo/src/y.ts' }, ahora: 5, cwd: '/repo' })
  expect(m.toques['src/y.ts']).toBe(5)
  expect(m.editados).toEqual([])
})

test('sembrarEditados: agrega sin repetir y sin toques', () => {
  const m = sembrarEditados(modeloVacio(), ['src/a.ts', 'src/a.ts', 'src/b.ts'])
  expect(m.editados).toEqual(['src/a.ts', 'src/b.ts'])
  expect(m.toques).toEqual({})
  expect(sembrarEditados(m, ['src/a.ts'])).toBe(m)
})
