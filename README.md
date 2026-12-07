<p align="center">
  <b>🇪🇸 Español</b> · <a href="README.en.md">🇬🇧 English</a>
</p>

<p align="center">
  <img src="docs/assets/dojo-ninja.svg" alt="Mascota de dojo-dev-kit: Clawd, la mascota de Claude Code, vestido de ninja en pixel art" width="180">
</p>

<h1 align="center">agentic-dojo-kit</h1>

<p align="center">
  Kit para trabajar con teams de agentes de Claude Code en cualquier repositorio.<br>
  <a href="https://linuxshark.github.io/dojo/">Portal del kit</a> ·
  <a href="https://linuxshark.github.io/dojo/arquitectura/#/dojo-dev-kit/0">Diagrama interactivo</a> ·
  <a href="docs/adoptar.md">Adoptarlo</a>
</p>

> **Estado:** el kit trae **un plugin, `dojo-dev-kit`**, con el team de agentes, la skill que lleva el paquete de
> principio a fin, un panel al lado del chat y un hook que impide que los agentes commiteen o desplieguen. El motor del
> gate, la selección por dominios, el ejemplo y la CI **todavía no existen** ([Hoja de ruta](#hoja-de-ruta)): el gate
> lo pone tu proyecto.

## Qué resuelve

Cuando un team de agentes implementa un paquete, hacen falta tres cosas que cada proyecto termina copiando a mano (y
las copias se desvían):

- **Un team que no asuma tu stack.** Agentes de backend, frontend, QA, seguridad y despliegue que leen tu stack y tus
  comandos del `CLAUDE.md` de tu proyecto en vez de traerlos escritos.
- **Una secuencia fija.** Plan → tasks con TDD y revisión de QA → thermos → gate → informe, con una compuerta para los
  cambios irreversibles y la regla de que solo la persona dueña commitea.
- **Saber si te necesitan sin leer el chat.** Un agente espera un permiso, te hace una pregunta, hay un cambio
  irreversible por aprobar o ya toca commitear.

El panel responde lo último y te avisa con toast, sonido y, si quieres, notificación push:

```
╭────────────────────────────────────────────────────────────────────────────────────────────────✕─╮
│ ✻ Paquete: carrito · fase: Tasks                                                            1:22 │
│ ● Plan ─  ◉ Tasks  ─ ○ anti-slop ─ ○ thermos ─ ○ gate ─ ○ Informe                                │
│ El team implementa las tasks del plan                                                            │
│ pagos ──────────────────────────────────── correo ──────────  docs/carrito/plan.md               │
│ ⢩⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣷⣶⣶⣶⣶⣶⠶⠄  ⠩⢿⣿⣿⣿⣿⣿⣿⣿⣿⣿⠿⠷⠶⠦⠤⠤  ⠙⣿⣿⣿⣿⣿⣿⣿⣿⣿⣉⣁⣀      Avance  0/6 tasks ───────────────  │
│ ⠐⣛⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣯⡭⠍⠉⠉⠉⠉⠉⠁   ⠐⣿⣿⣿⣿⣿⣿⣿⣿⣟⣛⣛⣛⣉⣉⡉   ⠈⢽⣿⣿⣿⣿⣿⣿⣿⣿⣿⣧⡤⠤⠤⠤⠤  pagos    ░░░░░░░░░░ 0/4   T1 ·  T… │
│  ⠛⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⡿⠿⠿⠿⠿⠋⠁ ⠰⣿⣿⣿⣿⣿⣿⣿⣿⣿⣛⣉⣉⣉⡉⠉   ⠠⣾⣿⣿⣿⣿⣿⣿⣿⣛⣛⣓⣒⣂⣀⣀   correo   ░░░░░░░░░░ 0/2   T5 ·  T… │
│ ⢸⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⡿⠿⠶⠶⠒ ⢐⣻⣿⣿⣿⣿⣿⣿⣿⡿⠖⠒⠒⠒⠒    ⢠⣽⣿⣿⣿⣿⣿⣿⣿⡿⠭⠭⠭⠥⠤⠤   Agentes  1 en espera ────────────  │
│ ⠐⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⡿⠿⠿⠿⠿⠭⠤⠤⠄⠨⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣯⣭⣭⣭⡤  ⢨⣿⣿⣿⣿⣿⣿⣿⣿⣯⣍⣉⣉⠉⠉    · backend-t4    idle 0 min         │
│ ⠘⠿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣯⣭⣭⣭⣭⠍⠉⠁ ⠘⣿⣿⣿⣿⣿⣿⣿⣿⣿⣯⣭⠭⠭⠭⠉⠉  ⠨⣿⣿⣿⣿⣿⣿⣿⣿⣶⣶⣶⣶⣶⣶⣖⠒⠂ Gate: sin veredicto                │
│ ⡰⠿⠿⠿⠿⠿⠿⠿⠿⠿⠿⠿⠿⠿⠿⠷⠶⠶⠶⠖⠒⠂  ⢀⣾⣿⣿⠿⠿⠿⠿⠿⠟⠛⠛⠛⠛⠉⠉⠉⠉  ⣿⣿⣿⣿⣿⣿⣿⣿⠿⠿⠷⠶⠤⠤⠤⠤⠄ thermos: sin veredicto             │
│ ⢒⣒⣶⣶⣶⣶⣶⣶⣶⣶⣶⣶⣶⣖⣂⡀        ⢲⣶⣶⣶⣶⣶⣶⣶⣶⣶⣶⣶⣤⣀⣀⣀⡀  ⢰⣾⣿⡿⠿⠿⠿⠿⠿⠟⠛⠛⠛⠛⠛⠉⠁  anti-slop: sin veredicto           │
│  ⠛⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣭⠭⠭⠭⠭⠭  ⢽⣿⣿⣿⣿⣿⣿⣿⣿⣿⣶⣶⣶⣤⡤⠤⠄ ⢶⣶⣶⣶⣶⣶⣶⣶⣶⣶⣶⣀⣀⣀⡀                                       │
│ ⢠⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣯⣭⣭⡭⠤⠤⠄  ⢠⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⡶⠶⠦⠤⠄  ⢨⣿⣿⣿⣿⣿⣿⣿⣿⣛⣒⣒⣒⣒                                        │
│ ⢀⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⡿⠿⠿⠿⠿⠿⠿⠦   ⢐⣾⣿⣿⣿⣿⣿⣿⣿⣿⣯⣭⣭⠭     ⠘⣻⣿⣿⣿⣿⣿⣿⣿⣯⣍⣉⣉⠉                                        │
│ ⢈⣉⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣯⣭⣭⣭⣭⣭⣭⣤⡤⠤⠄⠐⢿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣯⡤⠤⠤⠤⠤⠄⢠⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣷⣶⣶⡶⠒⠂                                    │
│ ⢐⣛⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣶⣶⣶⣶⣶⣶⣒⣒⣂ ⠈⢻⣿⣿⣿⣿⣿⣿⣿⣿⣿⡿⠷⠶⠶⠖   ⢐⣻⣿⣿⣿⣿⣿⣿⣿⣿⣿⣶⣶⠶⠦⠤⠄                                     │
│ ⠌⠛⠛⠛⠛⠛⠛⠛⠛⠛⠛⠛⠛⠛⠛⠛⠒⠒⠒⠒⠒⠂  ⠨⠽⠿⠿⠛⠛⠛⠛⠛⠛⠛⠒⠒⠒⠒⠒⠒⠒⠂⠐⠛⠛⠋⠉⠉⠉⠉⠉⠉⠉⠁                                          │
╰──────────────────────────────────────────────────────────────────────────────────────────────────╯
```

A la izquierda, el mapa braille: cada carpeta en su recuadro y cada archivo en una cajita con la textura de su código; se
encienden al editarse. Aparece en terminal con 84 columnas o más; más estrecho, o en escritorio, el panel queda solo
con la columna de texto (detalle en [`dojo-dev-kit/README.md`](dojo-dev-kit/README.md#panel-del-paquete)).

## Qué trae el plugin

| Pieza | Qué hace | Cómo se usa |
|---|---|---|
| Agentes `backend`, `frontend`, `qa`, `security`, `deployment` | Implementan, revisan y preparan el despliegue. `qa` es la única fuente del flujo de revisión | Tipo de agente `dojo-dev-kit:<rol>` |
| Skill `implementa-paquete` | Arma solo los roles que pide el plan y lo lleva hasta el informe de cierre | «activa el team e implementa <plan>» o `/dojo-dev-kit:implementa-paquete <plan>` |
| Skill `adoptar` | Detecta el stack de tu repo, recomienda solo lo que corresponde y deja el kit configurado con tu confirmación | «adopta el kit» o `/dojo-dev-kit:adoptar` |
| Panel del paquete | Fase, avance por dominio, agentes y alertas al lado del chat. Apagado por defecto | «… con el mod» al final del prompt, o `/panel on` |
| Hook de protección | Bloquea `git commit`, `git push`, `git tag` y despliegues hechos desde Claude Code | Automático en proyectos con `.claude/dojo/` |
| `extras/thermos/` | Los dos revisores que pide thermos, para copiar a tu proyecto | Ver [`docs/adoptar.md`](docs/adoptar.md#5-thermos-y-sus-revisores-opcional) |

## Arquitectura

[![Arquitectura de dojo-dev-kit, paso a paso](docs/arquitectura/arquitectura.gif)](https://linuxshark.github.io/dojo/arquitectura/#/dojo-dev-kit/0)

En seis pasos: la persona dueña aprueba un plan; el lead (sesión principal) lo lleva con la skill
`implementa-paquete`; el team trabaja las tasks `T<N>`; el hook `proteger.mjs` corta `git commit`/`git push`; la
revisión y el gate escriben el estado con `estado.mjs`; el panel avisa «te toca commitear» y la persona dueña commitea.

- El mod (`dojo-dev-kit/`) observa la sesión de Claude Code a través de hooks: agentes, permisos, preguntas, tools y tasks.
  `register.tsx` es el único módulo con efectos. La lógica (modelo observado, lectura del plan, fase y alertas) vive
  en módulos puros y testeados.
- Lo que el mod no puede observar en vivo (veredicto del gate, resultado de la revisión, cambios irreversibles) lo
  lee de `.claude/estado-paquete.json`. Ese archivo lo escribe **solo** `estado.mjs`, que llama el gate de tu
  proyecto, sea cual sea su stack.
- Un veredicto ausente se dibuja `sin veredicto`, nunca verde. «Te toca commitear» exige que el gate esté verde, que
  la revisión no tenga problemas abiertos y que la huella del árbol coincida con la de ambos veredictos.

La versión interactiva (pasos, pausa, exportar SVG/PNG) está en
[`docs/arquitectura/index.html`](docs/arquitectura/index.html) y, publicada, en
<https://linuxshark.github.io/dojo/arquitectura/>, dentro del portal del kit (el sitio de LinuxShark sirve una copia
del build; al regenerar el diagrama, vuelve a copiar `docs/arquitectura/` a `dojo/arquitectura/` de ese repo). En local hay que servirla, porque los módulos no cargan
con `file://`: `cd docs/arquitectura && python3 -m http.server` y abre `http://127.0.0.1:8000/`. Añade `?tema=claro`
a la URL para verla en claro.

### Regenerar el diagrama

La fuente es [`docs/arquitectura/dojo-dev-kit.json`](docs/arquitectura/dojo-dev-kit.json), una lección de
[arch-explainer](https://github.com/linuxshark/arch-explainer) (diagramas isométricos animados por pasos). Desde un
clon de arch-explainer, con `KIT` apuntando a este repo:

```bash
npm install
rm -rf "$KIT/docs/arquitectura/index.html" "$KIT/docs/arquitectura/assets"
LECCION="$KIT/docs/arquitectura/dojo-dev-kit.json" TEMA=oscuro npm run build -- --outDir "$KIT/docs/arquitectura"
```

Para volver a grabar el GIF (requiere ffmpeg y Playwright con Chromium, ver el README de arch-explainer):

```bash
(cd "$KIT/docs/arquitectura" && python3 -m http.server 8000) &
node scripts/grabar-gif.mjs http://127.0.0.1:8000/ dojo-dev-kit "$KIT/docs/arquitectura/arquitectura.gif" 1000 80 30
```

## Requisitos

Imprescindibles:

- Claude Code 2.1.332 o superior.
- `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` y teammates en proceso (los que corren en paneles propios de tmux no se
  ven en el panel).
- Node 22 o superior para el hook y `estado.mjs` (sin dependencias npm).
- git.

Opcionales, de terceros (el kit no los redistribuye; los instalas tú):

- **thermos**, para la revisión de cierre del paquete. Sin él, la skill lo dice en el informe y sigue.
- **La máquina** según el stack: anti-slop (oxlint) en JS/TS, ruff en Python, golangci-lint en Go, con el trinquete
  del kit contra un baseline. En otros stacks no hay máquina con trinquete; `qa` usa el lint de `## Comandos` o lo
  reporta como «no configurado».

De dónde viene cada uno: ver [Créditos](#créditos).

## Instalación

```
/plugin marketplace add linuxshark/agentic-dojo-kit
/plugin install dojo-dev-kit@agentic-dojo-kit
```

Desde la terminal: `claude plugin marketplace add linuxshark/agentic-dojo-kit` y
`claude plugin install dojo-dev-kit@agentic-dojo-kit`. Para desarrollar el kit desde un clon:
`claude --plugin-dir <ruta>/agentic-dojo-kit/dojo-dev-kit`.

Instalado, el panel está **apagado** y el hook no hace nada hasta que el proyecto tenga `.claude/dojo/`: tus sesiones
funcionan igual que antes.

## Adoptar en tu repo

Con el plugin instalado, abre una sesión en tu repo y escribe:

```
/dojo-dev-kit:adoptar
```

La skill detecta tu stack (lenguajes, frameworks, gestores, linters, comandos y CI), te muestra un resumen, recomienda
solo lo que corresponde con la fuente original de cada herramienta y te pregunta en una tanda qué aceptas. Con tu
confirmación crea `.claude/dojo/`, copia los scripts del kit con su versión, instala thermos desde su fuente,
configura el trinquete de «la máquina» y propone las secciones del `CLAUDE.md` que te faltan (nunca toca las que ya
tienes): antes te entrevista sobre despliegue, archivos sensibles, irreversibles y documentos, con una propuesta sacada
de tu repo y la opción «No sé, elige tú». No commitea: el informe final dice qué commitear. Repetirla solo ofrece lo pendiente: lo que cambió y lo que
rechazaste antes (se vuelve a ofrecer; no se guarda ningún «no»).

Lo que queda en tu proyecto (el plugin no se edita):

- `.claude/dojo/`: marca el proyecto como adoptado (activa los hooks). Opcionalmente `proteger.json` para ampliar o
  recortar la lista de comandos bloqueados, `permisos.json` para apagar los permisos de los agentes vía el lead (ver
  el README del plugin), `<rol>.md` con notas para un solo rol, y `trinquete.json` +
  `trinquete-baseline.json` si configuraste la máquina.
- Seis secciones en tu `CLAUDE.md`: `## Stack`, `## Comandos`, `## Despliegue`, `## Archivos sensibles`,
  `## Irreversibles` y `## Documentos del paquete`. Si falta una, el agente lo dice y no inventa.
- `scripts/estado.mjs` (si quieres el panel) y `scripts/trinquete.mjs` (si configuraste la máquina), copiados del
  plugin con marca de versión.
- Tu gate, que avisa al panel con `estado.mjs` en cada capa.
- thermos y sus dos revisores en `.claude/agents/`, si los usas.

Qué hace la skill paso a paso, el procedimiento manual sin ella, la plantilla de las secciones y cómo migrar un
`.claude/agents/` que ya tenías: [`docs/adoptar.md`](docs/adoptar.md).

## El plan que lee el team

```markdown
# Carrito · Plan

Dominios: pedidos, pagos · Equipo: backend, qa · Irreversibles: ninguno

## Task 1 — Calcular el total [backend]

## Task 2 — Mensajes de confirmación [backend]

Dominios: correo
```

- El encabezado declara `Dominios`, `Equipo` (los roles que entran), `Irreversibles` y, si hace falta, `Rama`. Una
  task que toca otros dominios los declara en su propia línea.
- El team titula sus tasks `T<N> — …`, igual que «## Task N» del plan. Las demás se cuentan como «sin dominio».
- Si el lead no registró las tasks, el panel deduce el avance de los agentes `<rol>-t<N>`, pero nunca marca una task
  como hecha: con QA terminado sale `T<N> ?` (veredicto desconocido).
- Cuando QA rechaza una task, la reabre con `TaskUpdate status: in_progress`. Si una task se reabre dos veces, el
  panel avisa.

Para arrancar:

```
activa el team e implementa docs/carrito/plan.md con el mod
```

«con el mod» enciende el panel (también `/panel on`; se apaga con `/panel off` o al cerrar la sesión).

## Ciclo de un paquete

La secuencia vive solo en la skill `implementa-paquete`; el flujo de revisión, solo en el agente `qa`.

1. **Plan:** la persona dueña aprueba un plan con tasks, dominios y equipo.
2. **Tasks:** el lead arma solo los roles del plan; cada task va con TDD y QA la revisa. Un cambio irreversible va
   solo, se ensaya en un entorno desechable y espera la aprobación explícita de la persona dueña.
3. **Revisión:** la máquina (si está configurada) y thermos revisan el cambio; el lead registra el resultado con
   `estado.mjs`.
4. **Gate:** el gate de tu proyecto corre una vez y escribe su veredicto.
5. **Informe:** con gate verde vigente y thermos sin problemas abiertos, el panel avisa «te toca commitear». La
   persona dueña revisa y commitea desde su terminal.

## Opciones del panel

En la configuración del plugin (`dojo-dev-kit`):

| Opción | Defecto | Qué hace |
|---|---|---|
| `push` | `false` | Además del toast y el sonido, manda una notificación push (app de Claude) en los avisos importantes |
| `umbralInactividadMin` | `10` | Minutos sin actividad de un agente antes de avisar |

## Desarrollo

```bash
claude plugin test dojo-dev-kit                    # tests del panel
claude plugin validate dojo-dev-kit
node --test dojo-dev-kit/scripts/*.test.mjs dojo-dev-kit/hooks/proteger.test.mjs dojo-dev-kit/hooks/permisos.test.mjs
node dojo-dev-kit/scripts/generar-aviso.mjs        # regenera dojo-dev-kit/assets/aviso.wav
```

## Hoja de ruta

Pieza 2, en diseño:

- Motor del gate en Node (`scripts/gate.mjs`) que lee las capas desde JSON.
- Selección por dominios (`dominios.mjs`): qué correr según los dominios del plan y del diff. Un archivo sin dominio
  corre todo.
- Plantillas de spec, plan y ledger, un ejemplo mínimo en Node puro y el workflow de CI.

## Créditos

El kit se apoya en trabajo de terceros. No redistribuye ninguno: cada uno se instala desde su fuente original, con
su propia licencia.

| Qué | Para qué lo usa el kit | Fuente |
|---|---|---|
| thermos (`thermos`, `thermo-nuclear-review`, `thermo-nuclear-code-quality-review`) | El juez: revisión de cierre del paquete. Los dos revisores de `dojo-dev-kit/extras/thermos/` son definiciones propias que lo invocan | [cursor/plugins](https://github.com/cursor/plugins) |
| anti-slop (`install-anti-slop`) | La máquina en proyectos JS/TS: reglas de oxlint como trinquete | [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop) |
| oxlint | Linter detrás de anti-slop; el trinquete lo corre con su adaptador | [oxc-project/oxc](https://github.com/oxc-project/oxc) |
| ruff | La máquina recomendada en proyectos Python, con el trinquete del kit | [astral-sh/ruff](https://github.com/astral-sh/ruff) |
| golangci-lint | La máquina recomendada en proyectos Go, con el trinquete del kit | [golangci/golangci-lint](https://github.com/golangci/golangci-lint) |
| Modelo de los dos árbitros (máquina y juez) | Base del flujo de revisión de `qa` | [Árbitros del Código](https://www.tododeia.com/community/arbitros-del-codigo) |
| Protocolo de cuatro pasos antes de mergear código de IA (caso real, diff mínimo, supuestos, regresión) | Los chequeos de «Código casi correcto» de `qa` y las líneas del informe de cada implementador | [Reel de Instagram](https://www.instagram.com/reel/DgVvTt4xC66/) |
| superpowers | Forma de trabajar con planes, TDD, subagentes y rulings con la que se construyó el kit | [obra/superpowers](https://github.com/obra/superpowers) |
| Vista en vivo del plugin Claude Security (Anthropic) | Idea del mapa braille del panel: riel de fases, treemap de archivos con textura de código y destellos. Código propio, nada copiado | plugin `claude-security`, marketplace `claude-plugins-official` |
| Treemap «squarified» (Bruls, Huizing y van Wijk, 2000) | Algoritmo del reparto del mapa (`treemap.ts`) | [Squarified Treemaps](https://doi.org/10.1007/978-3-7091-6783-0_4) |
| arch-explainer | Diagrama de arquitectura isométrico animado | [linuxshark/arch-explainer](https://github.com/linuxshark/arch-explainer) |

## Licencia

[MIT](LICENSE)
