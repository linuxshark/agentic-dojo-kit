# Pendientes del kit

## Panel del paquete

- **Fase sin `TaskCreate` (2026-11-28, visto en un proyecto real).** La fase de trabajo sale solo de las tasks que
  observan `TaskCreate`/`TaskUpdate` (`alTerminarTool` en `dojo-dev-kit/hooks/modelo.ts`, `faseDe` en
  `dojo-dev-kit/hooks/alertas.ts`). En una sesión donde esa herramienta no existe (ni cargada ni diferida), `modelo.tasks`
  queda vacío y el panel se queda en «fase: Plan» mientras avanzan las tasks. Solo sale de ahí cuando el gate empieza
  (`gate`) o queda verde con thermos `ok` (`Informe`). Fuentes alternativas propuestas: los agentes con nombre
  `T<N>-…` (ya aparecen en «Agentes») o las filas `| T<N> …` del ledger del plan en curso, si el proyecto lleva uno.
- **Plan en curso viejo cuando el prompt no nombra el plan.** El plan en curso es `plan || estado.plan`
  (`situacion` en `dojo-dev-kit/hooks/alertas.ts`). `plan` es el atom que se llena con la ruta `.md` del prompt que dice
  «con el mod» (`rutaDelPlan` en `dojo-dev-kit/hooks/encendido.ts`). Se queda con el valor anterior en dos casos: si el
  prompt no trae una ruta `.md` (el atom no se toca y sobrevive a las recargas del mod) o si el panel se enciende con
  `/panel on`. En esos casos manda el atom viejo o, si está vacío, `estado.plan`, que solo cambia cuando corren
  `estado.mjs gate-inicio --plan …` o `thermos --plan …`. Mientras tanto el panel muestra el paquete anterior (por
  ejemplo «Paquete: plans · no se pudo leer el plan: sin barras de avance»). Propuestas: `/panel on <ruta>`, borrar el
  atom `plan` en `/panel off`, o un subcomando `estado.mjs inicio --plan <ruta>` que el flujo del proyecto corra al
  empezar el paquete.
