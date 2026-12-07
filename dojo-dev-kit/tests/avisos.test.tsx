import { expect, mock, test } from 'claude-code/testing'

import type { Alerta } from '../hooks/alertas'
import { nuevas } from '../hooks/avisos'

const ORIGEN = { kind: 'composer' } as const
const PRESENTACION = { isFullscreen: false, columns: 80 } as const
const INICIO = { cwd: '/', surface: 'desktop', isInteractive: true } as const
const RUTA = '/sesion/.claude/estado-paquete.json'
const PLAN = 'docs/x/plan.md'
const FIN = '2026-11-28T10:05:00Z'
const ROJO = JSON.stringify({
  version: 1,
  plan: PLAN,
  gate: { estado: 'rojo', modo: 'plan', plan: PLAN, inicio: '2026-11-28T10:00:00Z', fin: FIN, capas: [] },
})
const IRREVERSIBLE = JSON.stringify({
  version: 1,
  plan: PLAN,
  gate: { estado: 'rojo', modo: 'plan', plan: PLAN, inicio: '2026-11-28T10:00:00Z', fin: FIN, capas: [] },
  irreversibles: { pendiente: true, motivo: 'db:push' },
})

const H = 'h'.repeat(64)
const OTRA = 'o'.repeat(64)
const VERDE = JSON.stringify({
  version: 1,
  plan: PLAN,
  gate: { estado: 'verde', modo: 'plan', plan: PLAN, inicio: '2026-11-28T10:00:00Z', fin: FIN, capas: [], huella: H },
  thermos: { fin: FIN, criticos: 0, importantes: 0, menores: 0, huella: H },
})
const COMMIT = `commit:${FIN}`

const alerta = (causa: string): Alerta => ({ causa, nivel: 'intervenir', texto: causa, push: true })

type Semilla = Record<string, unknown>

// Nada hay debajo del mod: cada hook estandariza al motor. Los atoms se observan por sus
// escrituras (el '$' del test no lleva 'state') y se siembran con `state.get` hasta su primera escritura.
function motor(on: any, semilla: Semilla = {}) {
  const reloj = mock.clock(on)
  mock.env(on, { ESTADO_PAQUETE: RUTA })
  const datos = { texto: undefined as string | undefined, plan: undefined as string | undefined }
  const lecturas: string[] = []
  const lecturasPlan: string[] = []
  const procesos: { argv: readonly string[]; init?: unknown }[] = []
  const proceso = { exitCode: 0, stdout: `${H}\n`, stderr: '' }
  const gits: { argv: readonly string[]; init?: any }[] = []
  const lecturasCrudas: any[] = []
  const git = { exitCode: 0, stdout: '', prefijo: '' }
  const blits: any[] = []
  const blitResponde: { deny?: string } = {}
  const escrituras: Record<string, number> = {}
  // Retiene la próxima lectura de `activo` y la responde `false`: un tick que encuentra el mod apagado.
  const bloqueo: { pedir: boolean; suelta?: () => void } = { pedir: false }
  const toasts: string[] = []
  const sonidos: unknown[] = []
  const notificaciones: { texto: string; opciones: any }[] = []
  const atoms: Record<string, unknown> = {}
  const forma: Record<string, string> = {
    activo: 'activo-1',
    avisadas: 'avisadas-1',
    estado: 'estado-1',
    plan: 'plan-1',
    modelo: 'modelo-3',
    leido: 'leido-1',
    huella: 'huella-1',
    perfiles: 'perfiles-1',
    apariencia: 'apariencia-1',
    delPlan: 'delplan-1',
  }

  on('state.get', async (_: unknown, e: any, next: any) => {
    if (e.key === 'activo' && bloqueo.pedir) {
      bloqueo.pedir = false
      await new Promise<void>((r) => (bloqueo.suelta = r))

      return { value: { value: { shape: 'activo-1', value: false }, version: 1 }, version: 1 }
    }
    if (e.key in semilla) {
      return { value: { value: { shape: forma[e.key], value: semilla[e.key] }, version: 1 }, version: 1 }
    }

    return next(e)
  })
  on('state.set', async (_: unknown, e: any, next: any) => {
    delete semilla[e.key]
    escrituras[e.key] = (escrituras[e.key] ?? 0) + 1
    atoms[e.key] = e.value !== null && typeof e.value === 'object' && 'value' in e.value ? e.value.value : e.value

    return next(e)
  })
  on('command.register', () => ({ value: { command: 'panel' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('prompt.submit', (_: unknown, e: any) => ({ text: e.text }))
  on('fs.read', (_: unknown, e: any) => {
    lecturasCrudas.push(e)
    if (e.path !== RUTA) {
      lecturasPlan.push(e.path)

      return datos.plan === undefined ? { deny: 'ENOENT' } : { value: datos.plan }
    }
    lecturas.push(e.path)
    if (datos.texto === undefined) return { deny: 'ENOENT' }

    return { value: datos.texto }
  })
  on('process.run', (_: unknown, e: any) => {
    if (e.argv[0] === 'git') {
      gits.push({ argv: e.argv, init: e.init })
      if (e.argv[1] === 'rev-parse') return { value: { exitCode: 0, stdout: `${git.prefijo}\n`, stderr: '' } }
      return { value: { exitCode: git.exitCode, stdout: git.stdout, stderr: '' } }
    }
    procesos.push({ argv: e.argv, init: e.init })

    return { value: { ...proceso } }
  })
  on('ui.blit', (_: unknown, e: any) => {
    blits.push(e)
    return blitResponde.deny ? { deny: blitResponde.deny } : { value: {} }
  })
  on('agent.list', () => ({ value: [] }))
  on('ui.toast', (_: unknown, e: any) => {
    toasts.push(e.text)

    return { value: undefined }
  })
  on('audio.play', (_: unknown, e: any) => {
    sonidos.push(e)

    return { value: undefined }
  })
  on('ui.notify', (_: unknown, e: any) => {
    notificaciones.push({ texto: e.text, opciones: e })

    return { value: { isSent: true, channel: 'test' } }
  })

  return { lecturasCrudas, reloj, datos, lecturas, lecturasPlan, procesos, proceso, gits, git, blits, blitResponde, escrituras, bloqueo, toasts, sonidos, notificaciones, atoms }
}

async function encender($: any) {
  await $.session.start(INICIO)
  await $.command.run({ command: 'panel', args: 'on', origin: ORIGEN, presentation: PRESENTACION })
}

test('nuevas: avisa solo lo no avisado y olvida lo ausente', () => {
  const a = alerta('a')
  const b = alerta('b')

  const uno = nuevas([a, b], ['a'])
  expect(uno.avisar).toEqual([b])
  expect(uno.avisadas).toEqual(['a', 'b'])

  const dos = nuevas([b], ['a', 'b'])
  expect(dos.avisar).toEqual([])
  expect(dos.avisadas).toEqual(['b'])

  const tres = nuevas([a, b], ['b'])
  expect(tres.avisar).toEqual([a])
  expect(tres.avisadas.sort()).toEqual(['a', 'b'])
})

test('gate rojo: un tick avisa una vez y el siguiente no repite', async ($, on) => {
  const m = motor(on)
  m.datos.texto = ROJO
  await encender($)

  await m.reloj.advance(2000)
  expect(m.toasts.length).toBe(1)
  expect(m.sonidos.length).toBe(1)
  expect(m.lecturas).toEqual([RUTA])
  expect(m.atoms.avisadas).toEqual([`gate-rojo:${FIN}`])

  await m.reloj.advance(2000)
  expect(m.toasts.length).toBe(1)
  expect(m.sonidos.length).toBe(1)
  expect(m.lecturas.length).toBe(2)
})

test('varias alertas en un tick: un toast cada una y un solo sonido', async ($, on) => {
  const m = motor(on)
  m.datos.texto = IRREVERSIBLE
  await encender($)

  await m.reloj.advance(2000)
  expect(m.toasts.length).toBe(2)
  expect(m.sonidos.length).toBe(1)
  expect((m.sonidos[0] as any).asset ?? (m.sonidos[0] as any).clip?.asset).toBe('assets/aviso.wav')
})

test('una causa que se va y vuelve avisa de nuevo', async ($, on) => {
  const m = motor(on)
  m.datos.texto = ROJO
  await encender($)
  await m.reloj.advance(2000)

  m.datos.texto = JSON.stringify({ version: 1, plan: PLAN })
  await m.reloj.advance(2000)
  expect(m.atoms.avisadas).toEqual([])

  m.datos.texto = ROJO
  await m.reloj.advance(2000)
  expect(m.toasts.length).toBe(2)
})

test('archivo truncado: estado ilegible, sin excepción ni toast', async ($, on) => {
  const m = motor(on)
  m.datos.texto = '{"version":1,'
  await encender($)

  await m.reloj.advance(2000)
  expect(m.atoms.estado).toEqual({ ok: false })
  expect(m.toasts).toEqual([])
  expect(m.sonidos).toEqual([])
})

test('archivo corrupto tras uno bueno: conserva lo observado y no repite avisos', async ($, on) => {
  const m = motor(on)
  m.datos.texto = ROJO
  await encender($)
  await m.reloj.advance(2000)
  expect(m.toasts.length).toBe(1)

  m.datos.texto = '{"version":1,'
  await m.reloj.advance(2000)
  expect((m.atoms.estado as any).ok).toBe(false)
  expect((m.atoms.estado as any).ultimo.gate.estado).toBe('rojo')
  expect(m.toasts.length).toBe(1)
  expect(m.atoms.avisadas).toEqual([`gate-rojo:${FIN}`])
})

test('sin archivo: estado vacío, sin toast', async ($, on) => {
  const m = motor(on)
  await encender($)

  await m.reloj.advance(2000)
  // El inicial ya es «sin estado»: no se reescribe.
  expect(m.atoms.estado ?? { ok: true, valor: null }).toEqual({ ok: true, valor: null })
  expect(m.toasts).toEqual([])
})

test('push apagado: no se llama ui.notify', { options: { push: false } }, async ($, on) => {
  const m = motor(on)
  m.datos.texto = ROJO
  await encender($)

  await m.reloj.advance(2000)
  expect(m.toasts.length).toBe(1)
  expect(m.notificaciones).toEqual([])
})

test('push encendido: gate-rojo notifica con key = la causa', { options: { push: true } }, async ($, on) => {
  const m = motor(on)
  m.datos.texto = ROJO
  await encender($)

  await m.reloj.advance(2000)
  expect(m.notificaciones.length).toBe(1)
  expect(m.notificaciones[0]!.opciones.key).toBe(`gate-rojo:${FIN}`)
  expect(m.notificaciones[0]!.opciones.title).toBe('Paquete')
})

test('recarga a mitad de paquete: el timer rearranca y no repite lo avisado', async ($, on) => {
  const m = motor(on, { activo: true, avisadas: [`gate-rojo:${FIN}`] })
  m.datos.texto = ROJO

  await $.session.start(INICIO)

  await m.reloj.advance(2000)
  expect(m.lecturas.length).toBe(1)
  expect(m.toasts).toEqual([])
  expect(m.sonidos).toEqual([])
})

test('apagado: ni fs.read ni toast, también tras advance', async ($, on) => {
  const m = motor(on)
  m.datos.texto = ROJO

  await $.session.start(INICIO)
  await m.reloj.advance(10_000)
  expect(m.lecturas).toEqual([])
  expect(m.toasts).toEqual([])
})

test('/panel off detiene el timer', async ($, on) => {
  const m = motor(on)
  m.datos.texto = ROJO
  await encender($)
  await m.reloj.advance(2000)
  expect(m.lecturas.length).toBe(1)

  await $.command.run({ command: 'panel', args: 'off', origin: ORIGEN, presentation: PRESENTACION })
  await m.reloj.advance(10_000)
  expect(m.lecturas.length).toBe(1)
})

test('commit: corre `node scripts/estado.mjs huella` una vez y lo cachea entre ticks', async ($, on) => {
  const m = motor(on)
  m.datos.texto = VERDE
  await encender($)

  await m.reloj.advance(2000)
  expect(m.procesos.map((p) => p.argv)).toEqual([['node', 'scripts/estado.mjs', 'huella']])
  expect(m.toasts).toEqual(['gate verde y thermos sin abiertos: te toca commitear'])
  expect(m.atoms.avisadas).toEqual([COMMIT])
  expect(m.atoms.huella).toBe(H)

  await m.reloj.advance(2000)
  await m.reloj.advance(2000)
  expect(m.procesos.length).toBe(1)
  expect(m.toasts.length).toBe(1)
})

test('commit: una huella actual distinta no avisa y deja el gate desactualizado', async ($, on) => {
  const m = motor(on)
  m.datos.texto = VERDE
  m.proceso.stdout = `${OTRA}\n`
  await encender($)

  await m.reloj.advance(2000)
  expect(m.toasts).toEqual([])
  expect(m.atoms.huella).toBe(OTRA)
})

test('commit: si el proceso falla o no hay huella, no hay commit y la huella queda vacía', async ($, on) => {
  const m = motor(on)
  m.datos.texto = VERDE
  m.proceso.exitCode = 1
  m.proceso.stdout = ''
  await encender($)

  await m.reloj.advance(2000)
  expect(m.procesos.length).toBe(1)
  expect(m.toasts).toEqual([])
  expect(m.atoms.huella).toBe('')
})

test('la huella solo se pide cuando se cumplen las demás condiciones de commit', async ($, on) => {
  const m = motor(on)
  m.datos.texto = ROJO
  await encender($)
  await m.reloj.advance(2000)
  expect(m.procesos).toEqual([])

  m.datos.texto = VERDE.replace('"importantes":0', '"importantes":1')
  await m.reloj.advance(2000)
  expect(m.procesos).toEqual([])

  m.datos.texto = VERDE.replace('"estado":"verde"', '"estado":"corriendo"')
  await m.reloj.advance(2000)
  expect(m.procesos).toEqual([])
})

test('el plan se lee en el tick y queda en el atom leido', async ($, on) => {
  const m = motor(on, { plan: 'docs/x/plan.md' })
  m.datos.plan = 'Dominios: pagos\n## Task 1 — a\n'
  await encender($)

  await m.reloj.advance(2000)
  expect(m.lecturasPlan.length).toBe(1)
  expect(m.lecturasPlan[0]).toMatch(/docs\/x\/plan\.md$/)
  expect(m.atoms.leido).toEqual({ dominios: ['pagos'], tasks: { 1: { titulo: 'a', dominios: ['pagos'] } } })
})

test('un cd del shell no pierde el plan: se lee desde la raíz del proyecto, no desde el cwd', async ($, on) => {
  const m = motor(on, { plan: 'docs/x/plan.md' })
  on('session.root', () => ({ value: '/repo' }))
  on('session.cwd', () => ({ value: '/repo/frontend/src' }))
  m.datos.plan = 'Dominios: pagos\n## Task 1 — a\n'
  await encender($)

  await m.reloj.advance(2000)
  expect(m.lecturasPlan).toEqual(['/repo/docs/x/plan.md'])
})

test('plan ilegible en el tick: leido queda null', async ($, on) => {
  const m = motor(on, { plan: 'docs/x/plan.md', leido: { dominios: [], tasks: {} } })
  await encender($)

  await m.reloj.advance(2000)
  expect(m.atoms.leido).toBeNull()
})

test('el tick no escribe modelo si no cambió', async ($, on) => {
  const m = motor(on)
  await encender($)

  await m.reloj.advance(2000)
  await m.reloj.advance(2000)
  expect(m.escrituras.modelo).toBeUndefined()
})

test('el timer viejo no cancela al nuevo: solo detiene el suyo', async ($, on) => {
  const m = motor(on, { activo: true })
  m.datos.texto = ROJO
  await $.session.start(INICIO)

  m.bloqueo.pedir = true
  const avance = m.reloj.advance(2000)
  await new Promise((r) => setTimeout(r, 20))
  await $.command.run({ command: 'panel', args: 'off', origin: ORIGEN, presentation: PRESENTACION })
  await $.command.run({ command: 'panel', args: 'on', origin: ORIGEN, presentation: PRESENTACION })
  m.bloqueo.suelta?.()
  await avance

  const antes = m.lecturas.length
  await m.reloj.advance(2000)
  expect(m.lecturas.length).toBe(antes + 1)
})

// --- mapa braille ------------------------------------------------------------
const EDITADO = 'src/carrito/cupon.ts'

test('tick: lee el perfil de un editado una vez; ilegible queda null', async ($, on) => {
  const m = motor(on, { plan: PLAN, modelo: { agentes: {}, tasks: {}, permisos: {}, preguntas: {}, editados: [EDITADO], toques: {} } })
  m.datos.plan = 'línea\n  otra\n'
  await encender($)

  await m.reloj.advance(2000)
  const delEditado = () => m.lecturasPlan.filter((r) => r.endsWith(EDITADO)).length
  expect(delEditado()).toBe(1)
  expect((m.atoms.perfiles as any)?.[EDITADO]?.lineas).toBe(2)
  await m.reloj.advance(2000)
  expect(delEditado()).toBe(1)
})

test('tick: archivo que no se puede leer → perfil null', async ($, on) => {
  const m = motor(on, { plan: PLAN, modelo: { agentes: {}, tasks: {}, permisos: {}, preguntas: {}, editados: [EDITADO], toques: {} } })
  await encender($)

  await m.reloj.advance(2000)
  expect((m.atoms.perfiles as any)?.[EDITADO]).toBeNull()
})

test('encender consulta git status en la raíz y siembra solo lo que está al alcance del plan', async ($, on) => {
  const m = motor(on, { plan: PLAN })
  on('session.root', () => ({ value: '/repo' }))
  m.datos.plan = '## Task 1 — a\nEdita `src/carrito/a.ts`.\n'
  m.git.stdout = ' M app/src/carrito/a.ts\0?? app/src/carrito/b.ts\0?? app/notas-sueltas.txt\0 M app/src/otro/c.ts\0'
  m.git.prefijo = 'app/'
  await encender($)
  const status = m.gits.find((g) => g.argv[1] === 'status')
  expect(status?.argv).toEqual(['git', 'status', '--porcelain', '-z', '--untracked-files=all'])
  expect(status?.init?.cwd).toBe('/repo')

  await m.reloj.advance(2000)
  expect((m.atoms.modelo as any)?.editados).toEqual(['src/carrito/a.ts', 'src/carrito/b.ts'])
})

test('git status con error no siembra nada', async ($, on) => {
  const m = motor(on, { plan: PLAN })
  m.datos.plan = 'Edita `src/a.ts`.\n'
  m.git.exitCode = 128
  m.git.stdout = ' M src/a.ts\0'
  await encender($)
  await m.reloj.advance(2000)

  expect((m.atoms.modelo as any)?.editados ?? []).toEqual([])
})

const PANE_ANCHO = {
  plugin: 'dojo-dev-kit',
  component: 'Pane',
  requestId: 'dojo-dev-kit',
  surface: 'terminal',
  props: { title: 'Paquete', isFocused: false, bodyColumns: 120, placement: 'inline', scroll: { offset: 0, bodyRows: 18 }, view: {} },
} as const

function conPulso(): Record<string, unknown> {
  const ahora = Date.now()
  return {
    plan: PLAN,
    perfiles: { [EDITADO]: { lineas: 3, filas: [[0, 10], [2, 14], [0, 3]] } },
    modelo: {
      agentes: { a1: { nombre: 'backend-t4', tipo: 'x', estado: 'running', ultimaActividad: ahora, ultimoEditado: { ruta: EDITADO, en: ahora } } },
      tasks: {},
      permisos: {},
      preguntas: {},
      editados: [EDITADO],
      toques: { [EDITADO]: ahora },
    },
  }
}

test('animación: con movimiento hace blits; /panel off los detiene', async ($, on) => {
  const m = motor(on, conPulso())
  await encender($)
  const ui = await $.ui.mount(PANE_ANCHO as any)

  await m.reloj.advance(400)
  expect(m.blits.length).toBeGreaterThan(0)
  expect(m.blits[0].key).toBe('mapa')
  await $.command.run({ command: 'panel', args: 'off', origin: ORIGEN, presentation: PRESENTACION })
  const tras = m.blits.length
  await m.reloj.advance(1000)
  expect(m.blits.length).toBe(tras)
  await ui.unmount()
})

test('animación: un blit denegado detiene el timer', async ($, on) => {
  const m = motor(on, conPulso())
  m.blitResponde.deny = 'otro tamaño'
  await encender($)
  const ui = await $.ui.mount(PANE_ANCHO as any)

  await m.reloj.advance(400)
  expect(m.blits.length).toBe(1)
  await m.reloj.advance(1000)
  expect(m.blits.length).toBe(1)
  await ui.unmount()
})

test('tick: un binario (con NUL) no tiene textura: perfil null; la lectura pide un tope de bytes', async ($, on) => {
  const m = motor(on, { plan: PLAN, modelo: { agentes: {}, tasks: {}, permisos: {}, preguntas: {}, editados: [EDITADO], toques: {} } })
  m.datos.plan = 'RIFF\0\0WAVE'
  await encender($)

  await m.reloj.advance(2000)
  expect((m.atoms.perfiles as any)?.[EDITADO]).toBeNull()
  const lectura = m.lecturasCrudas.find((e) => e.path.endsWith(EDITADO))
  expect(lectura?.length ?? lectura?.options?.length).toBe(64 * 1024 + 1)
})
