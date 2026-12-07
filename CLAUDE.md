# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repo

`agentic-dojo-kit`: kit (en construcción) para publicar un protocolo de desarrollo con agentes (lead + team sobre un
plan, árbitros de revisión, gate, registro de decisiones). Hoy el código es el plugin `dojo-dev-kit/` (agentes,
skills `implementa-paquete` y `adoptar`, hook de protección, panel y scripts de adopción), que el repo publica como marketplace
(`.claude-plugin/marketplace.json`, nombre `agentic-dojo-kit`). Todo (código, comentarios, docs,
tests) va en español, salvo `README.en.md`: espejo en inglés de `README.md` que se actualiza en el mismo cambio. Los specs y planes de trabajo no se versionan aquí: este repo se comparte con la comunidad.

No hay `package.json`: el mod corre en el runtime de mods de Claude Code (importa de `'claude-code'`)
y `scripts/` es Node puro sin dependencias.

**Nadie commitea, pushea ni publica: la persona dueña del repo lo hace.** Al cerrar una task se informa y esa persona commitea.

## Estructura del kit

Piezas 1 y 2a (hechas): un solo plugin, `dojo-dev-kit/`. Adoptar = instalar el plugin y correr
`/dojo-dev-kit:adoptar` (o seguir a mano `docs/adoptar.md`), sin tocar el plugin.

- `agents/` — `backend`, `frontend`, `qa`, `security`, `deployment` (se lanzan como `dojo-dev-kit:<rol>`; no hay
  agente lead: el lead es la sesión principal). `qa.md` es la única fuente del flujo de revisión.
- `skills/implementa-paquete/SKILL.md` — única fuente de la secuencia del paquete (incluye la compuerta de
  irreversibles).
- `skills/adoptar/SKILL.md` — única fuente del procedimiento de adopción (`/dojo-dev-kit:adoptar`): detecta,
  recomienda con fuente, pregunta en una tanda y ejecuta lo aceptado; nunca escribe sin confirmación ni toca una
  sección existente del `CLAUDE.md`. La ruta del plugin sale de la carpeta de la skill (`<skill>/../../`).
- `scripts/` — `detectar.mjs` (stack y estado del kit → JSON; aplica `recomendaciones.json`, única fuente de qué se
  recomienda por stack), `copias.mjs` (`FUENTES_COPIABLES`, marca `dojo-dev-kit <versión>`, «vieja» por contenido),
  `instalar-thermos.mjs` (desde su fuente; skills ignoradas por git, revisores versionados), `trinquete.mjs` (la
  máquina: oxlint, ruff, golangci-lint contra `.claude/dojo/trinquete-baseline.json`; sale 2 si no corrió) y
  `estado.mjs`. Fixtures en `scripts/fixtures/<nombre>/`, tests `*.test.mjs` al lado.
- `hooks/hooks.json` — módulo del panel (`register.tsx`) + `PreToolUse` Bash → `hooks/proteger.mjs`, que bloquea
  commit, push, tag y despliegues solo si el proyecto tiene `.claude/dojo/` (config opcional
  `.claude/dojo/proteger.json`; inválida → lista por defecto y aviso, nunca se desactiva) y → `hooks/permisos.mjs`
  (solo con `agent_id`: allow si todo segmento está en `## Comandos` de `HEAD:CLAUDE.md`, exacto o con argumentos si la
  línea termina en ` …`, o en la base de lectura; si no, deny «pídeselo al lead»; `.claude/dojo/permisos.json`
  `{desactivado}`) + `UserPromptExpansion` de
  las dos skills → `hooks/banner.mjs` (banner con la versión de `plugin.json`; solo dibuja).
- `extras/thermos/` — los dos revisores de thermos; el proyecto los copia a `.claude/agents/` porque thermos los pide
  sin prefijo y los agentes de plugin solo se resuelven con prefijo.
- Los agentes y la skill leen del `CLAUDE.md` del proyecto adoptante `## Stack`, `## Comandos`, `## Despliegue`,
  `## Archivos sensibles`, `## Irreversibles`, `## Documentos del paquete`, y las notas opcionales
  `.claude/dojo/<rol>.md`. Si falta una sección, lo dicen y no inventan.

Pieza 2b (pendiente, diseño en borrador): agnóstico de stack con un ejemplo mínimo que pasa el gate sin instalar nada.

- `scripts/gate.mjs` (motor que lee capas de `gate.config.json`), `scripts/dominios.mjs` + `dominios.json` (selección
  por diff y plan; un archivo sin dominio selecciona todo: el filtro se equivoca hacia correr de más),
  `scripts/tests/` (`node --test`).
- `docs/flujo.md`, `docs/plantillas/` (spec, plan, ledger); `ejemplo/` (dos dominios en Node puro);
  `extras/anti-slop/`; `.github/workflows/gate.yml` (`node scripts/gate.mjs --todo`).
- `gate.mjs` escribirá el estado del panel con `estado.mjs`.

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
claude plugin test dojo-dev-kit                  # tests del mod (*.test.ts/tsx en dojo-dev-kit/tests, kit 'claude-code/testing')
claude plugin validate dojo-dev-kit
node --test dojo-dev-kit/scripts/*.test.mjs     # tests de los scripts (detector, copias, thermos, trinquete, estado)
node --test dojo-dev-kit/hooks/proteger.test.mjs # tests del hook de protección
node --test dojo-dev-kit/hooks/permisos.test.mjs # tests del hook de permisos de agentes
node --test dojo-dev-kit/hooks/banner.test.mjs   # tests del banner
node --test --test-name-pattern "<texto>" dojo-dev-kit/scripts/estado.test.mjs   # un test de estado.mjs
node dojo-dev-kit/scripts/generar-aviso.mjs      # regenera dojo-dev-kit/assets/aviso.wav
claude --plugin-dir ./dojo-dev-kit               # probar el mod en una sesión
```

Diagrama de arquitectura del README: la fuente es `docs/arquitectura/dojo-dev-kit.json` (lección de arch-explainer,
JSON sin imports, 6 pasos, en español y con nombres neutros). `docs/arquitectura/index.html` + `assets/` son el build
de esa sola lección en tema oscuro y `arquitectura.gif` su grabación. Si cambia la arquitectura, edita el JSON y
regenera build y GIF con los comandos de «Regenerar el diagrama» del README; revisa cada paso a ojo (sin textos
cortados ni solapados).

`claude plugin test` no filtra por nombre: para aislar, apunta a una carpeta o comenta temporalmente.

## Arquitectura del panel

Entrada: `hooks/hooks.json` → `hooks/register.tsx`, el único módulo con efectos (atoms, timer, fs, process, UI).
El resto de `hooks/` son funciones puras testeadas por separado (salvo `proteger.mjs` y `permisos.mjs`, que no son del
panel: son hooks de comando, con fs y git):

- `encendido.ts` — `pideMod` (frase exacta «con el mod», sin mayúsculas/tildes), `rutaDelPlan` (extrae el plan del
  prompt), `abrir` / `PANE`.
- `modelo.ts` — reductores de lo observado en vivo (agentes, permisos, preguntas, tools, ediciones) a partir de los
  hooks `tool.check`, `tool.call`, `agent.spawn` y `$.agent.list()`.
- `estado.ts` / `avisos.ts` — tipos y parseo de `.claude/estado-paquete.json` (`leerObservado` guarda el último
  estado bueno si el archivo es ilegible); `nuevas` deduplica alertas por causa.
- `plan.ts` — parsea el plan (`## Task N`, `Dominios: …`).
- `alertas.ts` — `situacion` combina modelo + estado + plan + huella → fase, veredictos y alertas; `listoParaHuella`
  decide si vale la pena pedir la huella.
- `vista.tsx` — `dibujar` recibe valores ya leídos (nunca lee atoms ni archivos); con terminal, color, archivos y
  ≥ 84 columnas (`dimensionesMapa`) dibuja el `Raster` del mapa a la izquierda y la columna compacta a la derecha.
- Mapa braille: `braille.ts` (lienzo 2×4 puntos → celdas base64), `perfil.ts` (textura de un archivo, rutas del plan
  y de `git status`, `alAlcanceDelPlan`), `treemap.ts` (squarified, agrupado por carpeta), `mapa.ts` (`seleccion`,
  `cuadro`, `hayMovimiento`, `porLeer`, paletas).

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
- La animación del mapa (`$.ui.blit` cada 80 ms) corre solo mientras `hayMovimiento`; un `deny` o `/panel off` la
  cancela y el siguiente render la rearma. El mapa nunca deduce «hecho».

## Archivo de estado

`dojo-dev-kit/scripts/estado.mjs` es el **único** escritor de `.claude/estado-paquete.json` (ruta sobrescribible con
`ESTADO_PAQUETE`); el panel solo lo lee. Contrato versión 1 y subcomandos (`gate-inicio`, `gate-capa`, `gate-fin`,
`thermos`, `irreversible`, `anti-slop`, `huella`) documentados en `dojo-dev-kit/README.md`; cualquier cambio de contrato debe tocar a la vez
`estado.mjs`, `hooks/estado.ts`, sus tests y el README. Un `--plan` distinto reinicia el archivo. `estado.mjs` escribe
de forma atómica (temporal + `rename`) y sale con 1 ante contrato inválido. Los proyectos que lo usan llevan una
**copia exacta** en su `scripts/` (con su test): un cambio aquí implica volver a copiarlo allí.

## Cómo se trabaja

- Planes con tasks `### Task N: … [rol]`, interfaces explícitas y casillas; se ejecutan con
  `superpowers:subagent-driven-development` o `superpowers:executing-plans`.
- TDD por task: test que falla → `claude plugin test dojo-dev-kit` FAIL → implementar → PASS + `claude plugin validate dojo-dev-kit`
  → informe.
- La lógica va en módulos puros sin `$`; `register.tsx` solo cablea eventos, avisos y dibujo.
- Los tests de UI montan el Pane en `terminal` y `desktop`.

## Convenciones del flujo que el panel lee

- Tasks del team tituladas `T<N> — …` (como «## Task N» del plan); el resto cae en «sin dominio».
- Respaldo si el lead no usó `TaskCreate`: agentes `<rol>-t<N>` (`conRespaldo` en `modelo.ts`). Nunca deduce «hecha»:
  agente activo → en curso; solo QA terminado → `revisada` (`T<N> ?`, no cuenta). Una task de `TaskCreate` manda.
- QA reabre la task rechazada con `TaskUpdate status: in_progress`.
- El plan declara `Dominios: a, b · …` en el encabezado y, si difiere, en cada task.

Requisitos de ejecución: Claude Code ≥ 2.1.332, `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`, teammates en proceso (los de
paneles tmux no se ven).
