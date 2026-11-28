// Avisos una vez por causa y lectura del archivo de estado. Puro: sin `$`.
import type { Alerta } from './alertas'
import type { Estado, EstadoObservado } from './estado'

// `avisadas` resultante: las causas presentes ya avisadas más las nuevas; las ausentes se olvidan,
// así una causa que vuelve avisa de nuevo.
export function nuevas(alertas: Alerta[], avisadas: string[]): { avisar: Alerta[]; avisadas: string[] } {
  const previas = new Set(avisadas)
  const avisar = alertas.filter((a) => !previas.has(a.causa))
  return { avisar, avisadas: alertas.map((a) => a.causa) }
}

// JSON inválido (p. ej. truncado a medio escribir) o de otra versión: `undefined`.
export function leerEstado(texto: string): Estado | undefined {
  try {
    const dato: unknown = JSON.parse(texto)
    if (typeof dato !== 'object' || dato === null || (dato as { version?: unknown }).version !== 1) return undefined
    return dato as Estado
  } catch {
    return undefined
  }
}

// Resultado de una lectura: el texto (o `undefined` si el archivo no existe) sobre lo observado antes.
export function leerObservado(texto: string | undefined, previo: EstadoObservado): EstadoObservado {
  if (texto === undefined) return { ok: true, valor: null }
  const valor = leerEstado(texto)
  if (valor !== undefined) return { ok: true, valor }
  const ultimo = previo.ok ? previo.valor : previo.ultimo
  return ultimo === undefined || ultimo === null ? { ok: false } : { ok: false, ultimo }
}
