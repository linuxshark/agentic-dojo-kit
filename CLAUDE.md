# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repo

`agentic-dojo-kit`: kit (en construcción) para publicar un protocolo de desarrollo con agentes (lead + team sobre un
plan, árbitros de revisión, gate, registro de decisiones). Hoy el único código es `panel/`, un mod de Claude Code
(`panel-paquete`) que muestra fase, avance y alertas del team al lado del chat. Todo (código, comentarios, docs,
tests) va en español. Los specs y planes de trabajo no se versionan aquí: este repo se comparte con la comunidad.

No hay `package.json`: el mod corre en el runtime de mods de Claude Code (importa de `'claude-code'`)
y `scripts/` es Node puro sin dependencias.

**Nadie commitea, pushea ni publica: la persona dueña del repo lo hace.** Al cerrar una task se informa y esa persona commitea.

## Hacia dónde va el kit (diseño en borrador, pendiente de aprobación)

Enfoque elegido: agnóstico de stack con un ejemplo mínimo que pasa el gate sin instalar nada; adoptar = editar
configuración y rellenar plantillas, sin tocar el motor. Estructura prevista (todavía no existe):

- `scripts/gate.mjs` (motor que lee capas de `gate.config.json`), `scripts/dominios.mjs` + `dominios.json` (selección
  por diff y plan; un archivo sin dominio selecciona todo: el filtro se equivoca hacia correr de más),
  `scripts/setup-skills.sh` (instala thermos dentro del proyecto), `scripts/tests/` (`node --test`).
- `.claude/` con agentes (backend, frontend, qa, security, deployment, 2 revisores thermo), skill
  `implementa-paquete`, y hook `PreToolUse` que bloquea `git commit`/`push`/despliegues.
- `docs/flujo.md`, `docs/adoptar.md`, `docs/plantillas/` (spec, plan, ledger); `ejemplo/` (dos dominios en Node puro);
  `extras/anti-slop/`; `.github/workflows/gate.yml` (`node scripts/gate.mjs --todo`).
- `gate.mjs` escribirá el estado del panel con `panel/scripts/estado.mjs`.

Restricciones del motor: sin dependencias npm, Node 22+, git, bash 3.2 (macOS) y Linux. Software de terceros (thermos,
anti-slop) no se redistribuye. Anti-objetivos que hay que vigilar al escribir:

- Ningún nombre, ruta, dominio, ID, correo ni secreto del proyecto de origen.
- El gate nunca da verde sin haber corrido lo que debía (tests saltados, cero tests, cero capas → rojo).
- Cada regla vive en un solo archivo y los demás remiten a él (el stack solo en `CLAUDE.md`, el flujo de revisión
  solo en `qa.md`).
- Configurar el kit no exige leer el motor.

## Comandos

Desde la raíz del repo:

```bash
claude plugin test panel                  # tests del mod (*.test.ts/tsx en panel/tests, kit 'claude-code/testing')
claude plugin validate panel
node --test panel/scripts/estado.test.mjs # tests de estado.mjs
node --test --test-name-pattern "<texto>" panel/scripts/estado.test.mjs   # un test de estado.mjs
node panel/scripts/generar-aviso.mjs      # regenera panel/assets/aviso.wav
claude --plugin-dir ./panel               # probar el mod en una sesión
```

Diagrama de arquitectura del README: la fuente es `docs/diagramas/arquitectura.json` (skill archify, tipo
`architecture`, `--quality showcase`). Si cambia la arquitectura, actualiza el JSON, vuelve a generar
`arquitectura.html` con `deliver` y vuelve a capturar `arquitectura.png` (solo el `<svg>`).

`claude plugin test` no filtra por nombre: para aislar, apunta a una carpeta o comenta temporalmente.

## Arquitectura del panel

Entrada: `hooks/hooks.json` → `hooks/register.tsx`, el único módulo con efectos (atoms, timer, fs, process, UI).
El resto de `hooks/` son funciones puras testeadas por separado:

- `encendido.ts` — `pideMod` (frase exacta «con el mod», sin mayúsculas/tildes), `rutaDelPlan` (extrae el plan del
  prompt), `abrir` / `PANE`.
- `modelo.ts` — reductores de lo observado en vivo (agentes, permisos, preguntas, tools, ediciones) a partir de los
  hooks `tool.check`, `tool.call`, `agent.spawn` y `$.agent.list()`.
- `estado.ts` / `avisos.ts` — tipos y parseo de `.claude/estado-paquete.json` (`leerObservado` guarda el último
  estado bueno si el archivo es ilegible); `nuevas` deduplica alertas por causa.
- `plan.ts` — parsea el plan (`## Task N`, `Dominios: …`).
- `alertas.ts` — `situacion` combina modelo + estado + plan + huella → fase, veredictos y alertas; `listoParaHuella`
  decide si vale la pena pedir la huella.
- `vista.tsx` — `dibujar` recibe valores ya leídos (nunca lee atoms ni archivos).

Flujo: apagado por defecto. Encendido (`prompt.submit` con «con el mod» o `/panel on`), un timer de 2 s ejecuta
`tick`: lee estado y plan, refresca agentes, calcula `situacion`, pide la huella (`node scripts/estado.mjs huella`
vía `$.process.run`, caché 10 s) solo cuando lo demás del commit ya se cumple, y emite toast/sonido/push por causa
nueva. Apagado no lee, no dibuja, no avisa; `/panel off` además limpia permisos y preguntas.

Invariantes a respetar:

- Los atoms llevan `shape: '<nombre>-N'`: si cambias la forma del valor, sube la versión (el motor rechaza lo guardado
  por una versión anterior).
- Los timers no sobreviven a una recarga: `session.start` los rearma si `activo` ya era true.
- Un veredicto ausente es `sin veredicto`, nunca verde. «Te toca commitear» exige gate verde (modo `plan`/`todo`) y
  thermos sin abiertos, del mismo plan, con `gate.huella == thermos.huella == huella actual`.
- Los hooks de interceptación llevan `.catch(($, e, next) => next(e))`: un fallo del mod nunca rompe el tool.

## Archivo de estado

`panel/scripts/estado.mjs` es el **único** escritor de `.claude/estado-paquete.json` (ruta sobrescribible con
`ESTADO_PAQUETE`); el panel solo lo lee. Contrato versión 1 y subcomandos (`gate-inicio`, `gate-capa`, `gate-fin`,
`thermos`, `anti-slop`, `huella`) documentados en `panel/README.md`; cualquier cambio de contrato debe tocar a la vez
`estado.mjs`, `hooks/estado.ts`, sus tests y el README. Un `--plan` distinto reinicia el archivo. `estado.mjs` escribe
de forma atómica (temporal + `rename`) y sale con 1 ante contrato inválido. Los proyectos que lo usan llevan una
**copia exacta** en su `scripts/` (con su test): un cambio aquí implica volver a copiarlo allí.

## Cómo se trabaja

- Planes con tasks `### Task N: … [rol]`, interfaces explícitas y casillas; se ejecutan con
  `superpowers:subagent-driven-development` o `superpowers:executing-plans`.
- TDD por task: test que falla → `claude plugin test panel` FAIL → implementar → PASS + `claude plugin validate panel`
  → informe.
- La lógica va en módulos puros sin `$`; `register.tsx` solo cablea eventos, avisos y dibujo.
- Los tests de UI montan el Pane en `terminal` y `desktop`.

## Convenciones del flujo que el panel lee

- Tasks del team tituladas `T<N> — …` (como «## Task N» del plan); el resto cae en «sin dominio».
- QA reabre la task rechazada con `TaskUpdate status: in_progress`.
- El plan declara `Dominios: a, b · …` en el encabezado y, si difiere, en cada task.

Requisitos de ejecución: Claude Code ≥ 2.1.332, `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`, teammates en proceso (los de
paneles tmux no se ven).
