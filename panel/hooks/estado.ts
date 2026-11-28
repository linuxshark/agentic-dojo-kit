// Forma del archivo de estado y lo que el mod observa de él. Puro: sin `$`.
// Los tipos reflejan lo que `validar` de scripts/estado.mjs acepta; types/index.d.ts los espeja a mano.

export const MINUTO = 60_000
export const SIN_VEREDICTO = 'sin veredicto'
export const FASES = ['Plan', 'Tasks', 'anti-slop', 'thermos', 'gate', 'Informe'] as const
export type Fase = (typeof FASES)[number]

export type Estado = {
  version: 1
  plan?: string
  gate?: {
    estado: 'corriendo' | 'verde' | 'rojo'
    modo: 'plan' | 'todo' | 'diff' | 'parcial'
    plan?: string
    inicio: string
    fin?: string
    // sha256 del árbol de trabajo al terminar el gate.
    huella?: string
    capas: {
      id: string
      nombre: string
      estado: 'corriendo' | 'verde' | 'roja' | 'omitida'
      dominios?: string[]
    }[]
  }
  // `huella`: el árbol de trabajo al registrar thermos.
  thermos?: { fin: string; criticos: number; importantes: number; menores: number; huella?: string }
  // `pendiente: false` con `motivo` es informativa: algo que corres tú después de commitear.
  irreversibles?: { pendiente: boolean; motivo?: string }
  antiSlop?: { estado: 'igual' | 'bajó' | 'subió' }
}

// Lo que el mod observa del archivo: `ok: false` es «estado ilegible» y conserva el último bueno.
export type EstadoObservado = { ok: true; valor: Estado | null } | { ok: false; ultimo?: Estado | null }

// El estado con el que se calculan las alertas: el leído, o el último bueno si el archivo está ilegible.
export function efectivo(obs: EstadoObservado): Estado | null {
  return obs.ok ? obs.valor : (obs.ultimo ?? null)
}
