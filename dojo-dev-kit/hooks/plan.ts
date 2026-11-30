// Lectura del plan y avance por dominio. Puro: sin `$`.

export type PlanLeido = {
  dominios: string[]
  tasks: Record<number, { titulo: string; dominios: string[] }>
}

// Tipo estructural mínimo: compatible con el `Modelo` de modelo.ts.
export type ModeloMinimo = {
  tasks: Record<string, { n?: number; titulo?: string; estado: 'pending' | 'in_progress' | 'revisada' | 'completed' }>
}

export type TaskDeDominio = { etiqueta: string; estado: 'pending' | 'in_progress' | 'revisada' | 'completed' }
export type Avance = { dominio: string; hechas: number; total: number; tasks: TaskDeDominio[] }

const SIN_DOMINIO = 'sin dominio'

function dominiosDe(linea: string): string[] {
  const valor = linea.replace(/^Dominios:/, '').split('·')[0] ?? ''
  return valor
    .split(',')
    .map((d) => d.trim())
    .filter(Boolean)
}

export function leerPlan(texto: string): PlanLeido {
  const plan: PlanLeido = { dominios: [], tasks: {} }
  let actual: number | undefined
  let propios: string[] | undefined
  const cerrar = () => {
    const t = actual === undefined ? undefined : plan.tasks[actual]
    if (t && propios) t.dominios = propios
    propios = undefined
  }
  for (const linea of texto.split('\n')) {
    const task = linea.match(/^#{2,3} Task (\d+)\b\s*(?:[—–-]\s*)?(.*)$/)
    if (task) {
      cerrar()
      actual = Number(task[1])
      plan.tasks[actual] = { titulo: (task[2] ?? '').trim(), dominios: [] }
      continue
    }
    if (!linea.startsWith('Dominios:')) continue
    if (actual === undefined) plan.dominios = dominiosDe(linea)
    else propios = dominiosDe(linea)
  }
  cerrar()
  // Hereda los del encabezado las tasks sin línea propia.
  for (const t of Object.values(plan.tasks)) if (t.dominios.length === 0) t.dominios = plan.dominios
  return plan
}

// Cada task del plan va a sus dominios (o a «sin dominio» si no tiene) con su estado en el modelo, `pending`
// mientras no exista. Las tasks del modelo sin `n` o con `n` ausente del plan van a «sin dominio».
// Única derivación del avance: la vista solo formatea `tasks`.
export function avance(plan: PlanLeido, modelo: ModeloMinimo): Avance[] {
  const filas = new Map<string, Avance>()
  const fila = (dominio: string) => {
    if (!filas.has(dominio)) filas.set(dominio, { dominio, hechas: 0, total: 0, tasks: [] })
    return filas.get(dominio)!
  }
  const sumar = (dominios: string[], etiqueta: string, estado: TaskDeDominio['estado']) => {
    for (const d of dominios) {
      const f = fila(d)
      f.total++
      if (estado === 'completed') f.hechas++
      f.tasks.push({ etiqueta, estado })
    }
  }
  for (const d of plan.dominios) fila(d)
  const delModelo = new Map<number, TaskDeDominio['estado']>()
  for (const m of Object.values(modelo.tasks)) if (m.n !== undefined && !delModelo.has(m.n)) delModelo.set(m.n, m.estado)
  for (const [n, t] of Object.entries(plan.tasks)) {
    sumar(t.dominios.length > 0 ? t.dominios : [SIN_DOMINIO], `T${n}`, delModelo.get(Number(n)) ?? 'pending')
  }
  for (const [id, m] of Object.entries(modelo.tasks)) {
    if (m.n !== undefined && plan.tasks[m.n] !== undefined) continue
    sumar([SIN_DOMINIO], m.titulo || id, m.estado)
  }
  return [...filas.values()].filter((f) => f.dominio !== SIN_DOMINIO || f.total > 0)
}
