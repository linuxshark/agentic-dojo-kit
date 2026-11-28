declare module 'claude-code' {
  // El contrato no puede importar: espeja `Estado` de hooks/estado.ts (que a su vez refleja scripts/estado.mjs).
  type EstadoDelArchivo = {
    version: 1
    plan?: string
    gate?: {
      estado: 'corriendo' | 'verde' | 'rojo'
      modo: 'plan' | 'todo' | 'diff' | 'parcial'
      plan?: string
      inicio: string
      fin?: string
      huella?: string
      capas: {
        id: string
        nombre: string
        estado: 'corriendo' | 'verde' | 'roja' | 'omitida'
        dominios?: string[]
      }[]
    }
    thermos?: { fin: string; criticos: number; importantes: number; menores: number; huella?: string }
    irreversibles?: { pendiente: boolean; motivo?: string }
    antiSlop?: { estado: 'igual' | 'bajó' | 'subió' }
  }

  interface PluginState {
    'panel-paquete': {
      activo: Shaped<boolean>
      modelo: Shaped<{
        agentes: Record<
          string,
          {
            nombre: string
            tipo: string
            estado: 'pending' | 'running' | 'waiting' | 'idle' | 'completed' | 'failed' | 'killed'
            ultimaActividad: number
            editando?: string
          }
        >
        tasks: Record<
          string,
          {
            id: string
            titulo: string
            n?: number
            estado: 'pending' | 'in_progress' | 'completed'
            reaperturas: number
          }
        >
        permisos: Record<string, { agenteId?: string; tool: string; desde: number }>
        preguntas: Record<string, { agenteId?: string; desde: number }>
        ultimaEdicion?: number
        editados: string[]
      }>
      estado: Shaped<
        | { ok: true; valor: EstadoDelArchivo | null }
        | { ok: false; ultimo?: EstadoDelArchivo | null }
      >
      avisadas: Shaped<string[]>
      plan: Shaped<string>
      // El plan en curso, leído por el tick (espeja `PlanLeido` de hooks/plan.ts); `null` si no se pudo leer.
      leido: Shaped<{
        dominios: string[]
        tasks: Record<number, { titulo: string; dominios: string[] }>
      } | null>
      // Huella consultada por el último tick: `null` no consultada, `''` sin resultado.
      huella: Shaped<string | null>
    }
  }
}
