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
    'dojo-dev-kit': {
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
            ultimoEditado?: { ruta: string; en: number }
          }
        >
        tasks: Record<
          string,
          {
            id: string
            titulo: string
            n?: number
            estado: 'pending' | 'in_progress' | 'revisada' | 'completed'
            reaperturas: number
          }
        >
        permisos: Record<string, { agenteId?: string; tool: string; desde: number }>
        preguntas: Record<string, { agenteId?: string; desde: number }>
        ultimaEdicion?: number
        editados: string[]
        toques: Record<string, number>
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
      // Perfiles del mapa (espeja `Perfil` de hooks/perfil.ts); `null` si no se pudo leer.
      perfiles: Shaped<Record<string, { lineas: number; filas: [number, number][] } | null>>
      // Espeja `Apariencia` de hooks/vista.tsx.
      apariencia: Shaped<{ paleta: 'oscura' | 'clara' | 'ninguna'; movimiento: boolean }>
      delPlan: Shaped<string[]>
    }
  }
}
