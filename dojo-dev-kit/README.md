# dojo-dev-kit

Plugin de Claude Code para trabajar con agent teams: agentes `backend`, `frontend`, `qa`, `security` y `deployment`
(tipo `dojo-dev-kit:<rol>`), la skill `implementa-paquete`, la skill `adoptar` (`/dojo-dev-kit:adoptar`), un hook que bloquea commit, push y despliegue hechos por
agentes, y el panel del paquete. Cómo adoptarlo en un proyecto: [`docs/adoptar.md`](../docs/adoptar.md) del repo.

```
/plugin marketplace add linuxshark/agentic-dojo-kit
/plugin install dojo-dev-kit@agentic-dojo-kit
```

Este README documenta el panel, el hook, los scripts y el contrato de `estado.mjs`.

## Panel del paquete

Muestra, al lado del chat, cómo va el team que implementa un paquete y te avisa cuando te toca intervenir. Responde dos
preguntas sin leer el chat: **¿me necesitan?** y **¿van bien?**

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

**Mapa braille** (solo en terminal, con el panel en el bloque sobre el prompt y al menos 84 columnas): los archivos
del paquete como treemap por carpeta, cada carpeta en un recuadro y cada archivo en una cajita con la textura de su código (sangría y largo de cada línea).

- Entran los editados desde que se encendió el mod, lo ya cambiado en `git status` que el plan nombra o vive en una
  carpeta que el plan nombra, y las rutas del plan que existen. Lo demás no entra: archivos sueltos serían ruido.
- Gris: sin tocar. Color: editado. Nunca verde por deducción (no se sabe qué archivo es de qué task hecha).
- Cada toque (Edit, Write, Read) destella; el último archivo que editó cada agente lleva su nombre encima.
- Paleta clara u oscura según el tema (`theme`, si no `COLORFGBG`); con `NO_COLOR` o `TERM=dumb` no hay mapa; con
  movimiento reducido no hay destellos. Sin mapa (escritorio, panel estrecho) el panel es el de siempre.

## Encendido

Está **apagado por defecto**: «activa el team e implementa <plan>» arranca la skill sin panel.

- Se enciende si el prompt dice **«con el mod»** como frase exacta (sin importar mayúsculas ni tildes): «activa el team
  e implementa docs/x/plan.md con el mod». «con el modelo» o «con el modo oscuro» no lo encienden.
- El plan en curso sale del prompt: si nombra varios `.md`, el que lleva `plan` en el nombre (si no, el último); sin
  `@` ni `./`, relativo a la raíz del proyecto de la sesión (un `cd` del shell no la mueve) y con `/`, igual que lo
  guarda `estado.mjs`.
- También con `/panel on`. Se apaga con `/panel off` o al cerrar la sesión.
- Apagado no dibuja, no avisa y no lee nada. `/panel off` además olvida los permisos y preguntas pendientes.

## Instalación

Por marketplace (recomendado):

```
/plugin marketplace add linuxshark/agentic-dojo-kit
/plugin install dojo-dev-kit@agentic-dojo-kit
```

Para desarrollar, desde un clon: `claude --plugin-dir <ruta>/agentic-dojo-kit/dojo-dev-kit`.

Requisitos: Claude Code 2.1.332 o superior, `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` y teammates en proceso. Los
teammates que corren en paneles propios de tmux no se ven. Node 22 o superior para el hook y `estado.mjs`.

## Banner

Al escribir `/dojo-dev-kit:adoptar` o `/dojo-dev-kit:implementa-paquete`, un hook `UserPromptExpansion` corre
`hooks/banner.mjs`, que muestra el banner del kit con la versión de `plugin.json`. Solo dibuja: no cambia el prompt y,
si falla, el comando sigue igual.

## Hook de protección

`hooks/proteger.mjs` corre antes de cada `Bash` y bloquea (exit 2, con el motivo) `git commit`, `git push`, `git tag`,
`gh pr create`, `gh pr merge`, `gh release`, `npm publish`, `docker push`, `kubectl apply`, `terraform apply`,
`gcloud run deploy`, `firebase deploy`, `vercel --prod` y `fly deploy`, también encadenados o con variables delante.

- Solo actúa si existe `.claude/dojo/` en la raíz git del cwd (o en el cwd sin git). Fuera de un proyecto adoptado deja
  pasar todo.
- `.claude/dojo/proteger.json` (`{ "desactivado": false, "agregar": [...], "quitar": [...] }`) amplía, recorta o
  desactiva la lista. Ilegible o con tipos malos: lista por defecto y aviso por stderr.
- Es una red contra descuidos: `sh -c`, `xargs`, alias y `$(…)` quedan fuera de su alcance. Si el propio hook falla,
  avisa y no bloquea.

## Permisos de los agentes

`hooks/permisos.mjs` corre antes de cada `Bash` de un agente del team (la entrada trae `agent_id`) para que la persona
dueña apruebe o rechace solo desde la sesión principal:

- **Corre sin preguntar** si cada segmento del comando es una línea del bloque ```` ```bash ```` (o `sh`, `shell`) de
  `## Comandos` del `CLAUDE.md` **commiteado** (`HEAD:CLAUDE.md`: lo que un agente agregue sin commitear no cuenta), o
  de la base de solo lectura (`git status`, `git diff`, `git log`, `git show`, `ls`, `pwd`, `head`, `tail`, `wc`,
  `grep`, con argumentos).
- Una línea declarada vale **tal cual**; si termina en ` …` (o ` ...`), acepta argumentos detrás: `npm test …` permite
  `npm test -- src/a.test.ts`.
- `2>&1` se tolera. Nunca se autoaprueban `>`, `<`, `$…`, `(…)`, `{…}`, `` `…` ``, la barra invertida con salto de
  línea, una variable delante (`VAR=x cmd`), opciones globales de git (`git -c`, `git -C`…), opciones de git que
  escriben o ejecutan (`--output`, `--ext-diff`, `--textconv`, `--no-index`…) ni ningún `git` si la config de git
  define `diff.external`, `core.fsmonitor` o un `textconv`/`command` de diff.
- **Lo demás se niega** con un motivo que le dice al agente que se lo pida al lead. El lead lo corre en la sesión
  principal (ver `skills/implementa-paquete/SKILL.md`) y la persona ve el diálogo de permiso de siempre.
- En la sesión principal no decide nada. Solo actúa si existe `.claude/dojo/`. `proteger.mjs` sigue bloqueando aunque
  el comando esté declarado.
- `.claude/dojo/permisos.json` (`{ "desactivado": true }`) lo apaga; inválido → aviso por stderr y sigue activo. Si el
  propio hook falla, avisa y no decide: manda el flujo normal de permisos.

## Opciones

En el menú de configuración del plugin (`pluginConfigs` → `dojo-dev-kit`):

| Opción | Defecto | Qué hace |
|---|---|---|
| `push` | `false` | Además del toast y el sonido, manda una notificación (app de Claude) para permisos, preguntas, irreversibles, commit, gate rojo y thermos con abiertos |
| `umbralInactividadMin` | `10` | Minutos sin actividad de un agente que corre antes de avisar |

## Alertas

| Causa | Origen |
|---|---|
| Un agente espera un permiso o te hace una pregunta | observado en vivo |
| Cambio irreversible pendiente de aprobación | archivo de estado |
| Gate verde y thermos sin abiertos, vigentes, del mismo plan y de la misma huella que el árbol de ahora: te toca commitear | archivo de estado + huella |
| Agente sin actividad, o la misma task reabierta dos veces | observado en vivo |
| Gate rojo, thermos con críticos o gate de cierre sin thermos | archivo de estado |

Cada alerta suena una vez por causa y se limpia sola. Un veredicto ausente se dibuja `sin veredicto`, nunca verde. Un
veredicto queda `desactualizado` si un agente edita algo después (edición observada) o si la huella del árbol cambió
(ediciones que el panel no vio: otra sesión, Bash, Codex, el editor); un gate parcial (`--dominios`) o sin plan nunca
habilita el commit.

**Huella.** «Te toca commitear» exige `gate.huella` y `thermos.huella` definidas, iguales entre sí e iguales a la huella
actual. El panel la pide con `node scripts/estado.mjs huella` (en la raíz del proyecto de la sesión, vía `$.process.run`) solo en el
tick en que lo demás del commit ya se cumple, y la cachea 10 s. Si el proceso falla o no hay huella, no hay commit y
el veredicto se dibuja `sin veredicto`. Un estado escrito por un `estado.mjs` sin huellas nunca habilita el commit.

**Irreversible informativa.** `irreversibles: {pendiente: false, motivo}` no bloquea el commit y lo agrega al aviso:
«… te toca commitear (pendiente: <motivo>, la corres tú)». Con `pendiente: true` sigue bloqueando y dispara la alerta
`irreversible`.

**Capas.** Con el gate corriendo, el panel muestra `gate: N/M · corriendo: <capa>`; con capas rojas, `rojas: <capas>`.

**Fase.** `Informe` solo con gate verde vigente y thermos `ok`; thermos con críticos o importantes abiertos se dibuja
`con abiertos`.

## Archivo de estado

`.claude/estado-paquete.json` en el proyecto (ignorado por git). Lo escribe **solo** `scripts/estado.mjs`: copia el
archivo a tu proyecto y llámalo desde tu gate. La variable `ESTADO_PAQUETE` cambia la ruta.

```bash
node scripts/estado.mjs gate-inicio --modo plan|todo|diff|parcial [--plan <ruta>] [--irreversible-motivo <texto>]
node scripts/estado.mjs gate-capa --id <id> --nombre <nombre> --estado corriendo|verde|roja|omitida [--dominios a,b]
node scripts/estado.mjs gate-fin --estado verde|rojo
node scripts/estado.mjs thermos --plan <ruta> --criticos N --importantes N --menores N
node scripts/estado.mjs irreversible --plan <ruta> --motivo <texto> | --aprobado
node scripts/estado.mjs anti-slop --estado igual|bajó|subió
node scripts/estado.mjs huella        # imprime la huella actual del árbol (sale 1 si no hay)
```

- `modo`: `plan` con `--plan`, `todo` con todo, `parcial` con solo una lista de dominios, `diff` sin argumentos. Solo
  `plan` y `todo` valen para el cierre.
- `irreversible --motivo` deja el cambio pendiente de aprobación; `--aprobado` lo marca `pendiente: false` y conserva el
  motivo. La compuerta de irreversibles la llevan solo `irreversible --motivo/--aprobado`: el gate del proyecto no
  debe pasar `--irreversible-motivo` (lo deja pendiente de nuevo). `gate-fin --cierra-irreversible` existe por
  compatibilidad y no debe usarlo un agente, solo la persona dueña. `gate-inicio` sin `--irreversible-motivo`
  conserva lo que ya hubiera del mismo plan.
- Un `--plan` distinto del que tiene el archivo lo reinicia: no se mezclan paquetes.
- Un fallo de `estado.mjs` no debe cambiar el resultado de tu gate: llámalo con `|| true` o equivalente.

Contrato (versión 1):

```json
{
  "version": 1,
  "plan": "docs/<feature>/plan.md",
  "gate": { "estado": "corriendo|verde|rojo", "modo": "plan|todo|diff|parcial", "plan": "…", "inicio": "<ISO>",
            "fin": "<ISO>", "huella": "<sha256>", "capas": [ { "id": "…", "nombre": "…", "estado": "corriendo|verde|roja|omitida" } ] },
  "thermos": { "fin": "<ISO>", "criticos": 0, "importantes": 0, "menores": 0, "huella": "<sha256>" },
  "irreversibles": { "pendiente": false, "motivo": "…" },
  "antiSlop": { "estado": "igual|bajó|subió" }
}
```

## Convenciones del flujo que el panel lee

- Las tasks del team se titulan `T<N> — …` como «## Task N» del plan; las demás van a «sin dominio».
- Si el lead no registró tasks, el avance sale de los agentes `<rol>-t<N>`: activo → en curso (⟳); solo su QA
  terminado → `T<N> ?` (veredicto desconocido, no cuenta como hecha). Nunca se deduce ✓.
- Gate, thermos y anti-slop solo cuentan si `.claude/estado-paquete.json` es del plan en curso.
- QA reabre (`TaskUpdate status: in_progress`) la task que rechaza.
- El plan declara `Dominios: a, b · …` en el encabezado y, si difiere, en cada task.

## Scripts

Node 22+ sin dependencias. Los que se copian al proyecto (`estado.mjs`, `trinquete.mjs` y los revisores de
`extras/thermos/`) llevan la marca `dojo-dev-kit <versión>` (la de `plugin.json`); el detector decide si una copia
quedó vieja comparando su contenido sin la marca.

| Script | Uso | Qué hace |
|---|---|---|
| `scripts/detectar.mjs` | `node scripts/detectar.mjs [ruta] [--json]` | Detecta lenguajes, frameworks, gestores, linters, comandos, CI y estado del kit (copias, thermos, choques, objetivos del trinquete y si tienen baseline), y aplica `recomendaciones.json`: una máquina ya configurada en el trinquete no se vuelve a recomendar. No ejecuta nada del proyecto ni usa la red |
| `scripts/recomendaciones.json` | datos | Qué se recomienda según el stack, con su fuente. Única fuente de esa regla |
| `scripts/copias.mjs` | módulo | `FUENTES_COPIABLES`, `conMarca`, `estadoCopia` (`falta`, `al-dia`, `vieja`, `sin-version`) |
| `scripts/instalar-thermos.mjs` | `node scripts/instalar-thermos.mjs <raiz> [--fuente <url-o-ruta>]` | Clona thermos desde su fuente, copia sus tres skills a `.claude/skills/`, los revisores a `.claude/agents/` y añade `.claude/skills/thermo*` al `.gitignore` |
| `scripts/trinquete.mjs` | `node scripts/trinquete.mjs [--actualizar]` (copia del proyecto) | Corre los linters de `.claude/dojo/trinquete.json` (`oxlint`, `ruff`, `golangci-lint`) y compara con `.claude/dojo/trinquete-baseline.json`. Sale 0 sin nuevos, 1 con nuevos, 2 sin config, baseline o linter |
| `scripts/estado.mjs` | ver «Archivo de estado» | Único escritor de `.claude/estado-paquete.json` |

## Desarrollo

```bash
claude plugin test dojo-dev-kit        # tests del mod
claude plugin validate dojo-dev-kit
node --test dojo-dev-kit/scripts/*.test.mjs dojo-dev-kit/hooks/proteger.test.mjs dojo-dev-kit/hooks/permisos.test.mjs
node dojo-dev-kit/scripts/generar-aviso.mjs   # regenera assets/aviso.wav
```
