import { expect, test } from 'claude-code/testing'

import { pideMod } from '../hooks/encendido'

const PLAN = 'activa el team e implementa docs/x/plan.md'

// Nada hay debajo del mod: cada hook estandariza al motor.
function motor(on: any) {
  const abiertos: any[] = []
  const prompts: string[] = []
  // `activo` se observa por sus escrituras: el '$' del test no lleva 'state'.
  const escrituras: unknown[] = []
  on('state.set', async (_: unknown, e: any, next: any) => {
    if (e.key === 'activo') escrituras.push(e.value?.value ?? e.value)
    return next(e)
  })
  on('command.register', () => ({ value: { command: 'panel' } }))
  on('ui.open', (_: unknown, e: any) => {
    abiertos.push(e)
    return { value: { isPlaced: true } }
  })
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('prompt.submit', (_: unknown, e: any) => {
    prompts.push(e.text)
    return { text: e.text }
  })
  return {
    abiertos,
    prompts,
    activo: () => escrituras.at(-1) ?? false,
    escrituras,
  }
}

const ORIGEN = { kind: 'composer' } as const
const PRESENTACION = { isFullscreen: false, columns: 80 } as const
const INICIO = { cwd: '/', surface: 'desktop', isInteractive: true } as const

test('pideMod: detecta «con el mod» sin importar mayúsculas ni tildes', () => {
  expect(pideMod(`${PLAN} con el mod`)).toBe(true)
  expect(pideMod(`${PLAN} CON EL MÓD`)).toBe(true)
  expect(pideMod(PLAN)).toBe(false)
})

test('pideMod exige «con el mod» como palabra completa', () => {
  expect(pideMod('escribe el spec con el modelo más fuerte')).toBe(false)
  expect(pideMod('prueba los pagos con el modo oscuro')).toBe(false)
  expect(pideMod('arma el flujo con el módulo nuevo')).toBe(false)
  expect(pideMod('implementa el plan, con el mod.')).toBe(true)
  expect(pideMod('con el mod')).toBe(true)
})

test('sin la frase el panel sigue apagado y no se abre', async ($, on) => {
  const { abiertos, prompts, activo, escrituras } = motor(on)
  await $.session.start(INICIO)
  await $.prompt.submit({ text: PLAN, wait: false, origin: ORIGEN })

  expect(activo()).toBe(false)
  expect(escrituras).toEqual([])
  expect(abiertos).toEqual([])
  expect(prompts).toEqual([PLAN])
})

test('con la frase se enciende, abre el panel y el prompt llega igual', async ($, on) => {
  const { abiertos, prompts, activo, escrituras } = motor(on)
  const texto = `${PLAN} con el mod`
  await $.session.start(INICIO)
  await $.prompt.submit({ text: texto, wait: false, origin: ORIGEN })

  expect(activo()).toBe(true)
  expect(abiertos.length).toBe(1)
  expect(abiertos[0].id).toBe('panel-paquete')
  expect(prompts).toEqual([texto])
})

test('/panel on enciende y /panel off apaga', async ($, on) => {
  const { abiertos, activo } = motor(on)
  await $.session.start(INICIO)

  await $.command.run({ command: 'panel', args: 'on', origin: ORIGEN, presentation: PRESENTACION })
  expect(activo()).toBe(true)
  expect(abiertos.length).toBe(1)

  const r = await $.command.run({ command: 'panel', args: 'off', origin: ORIGEN, presentation: PRESENTACION })
  expect(activo()).toBe(false)
  expect(r.text).toBe('Panel apagado.')
})
