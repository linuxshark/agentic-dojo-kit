# Panel del paquete

Mod de Claude Code que muestra, al lado del chat, cómo va el team que implementa un paquete y te avisa cuando te toca
intervenir. Responde dos preguntas sin leer el chat: **¿me necesitan?** y **¿van bien?**

```
Paquete: carrito · fase: Tasks                                    27:05
○ Plan │ ● Tasks │ ○ anti-slop │ ○ thermos │ ○ gate │ ○ Informe
⚠ Te necesitan: backend espera un permiso (Bash)
pagos   ███████░░░ 3/4   T1 ✓  T2 ✓  T3 ✓  T4 ⟳
correo   ██████████ 2/2   T5 ✓  T6 ✓
Agentes  ✻ backend (idle 4 min) · ✻ qa (idle 1 min)
Gate: sin veredicto · thermos: sin veredicto · anti-slop: igual
```

## Encendido

Está **apagado por defecto**. Instalado, «activa el team e implementa <plan>» funciona igual que siempre.

- Se enciende si el prompt dice **«con el mod»** como frase exacta (sin importar mayúsculas ni tildes): «activa el team
  e implementa docs/x/plan.md con el mod». «con el modelo» o «con el modo oscuro» no lo encienden.
- El plan en curso sale del prompt: si nombra varios `.md`, el que lleva `plan` en el nombre (si no, el último); sin
  `@` ni `./`, relativo al cwd y con `/`, igual que lo guarda `estado.mjs`.
- También con `/panel on`. Se apaga con `/panel off` o al cerrar la sesión.
- Apagado no dibuja, no avisa y no lee nada. `/panel off` además olvida los permisos y preguntas pendientes.

## Instalación

El mod se carga desde esta carpeta; el proyecto que lo usa no lo copia.

- Una sesión: `claude --plugin-dir <ruta>/agentic-dojo-kit/panel`
- Siempre (recomendado): en `~/.claude/settings.json`, dentro de `env`:
  `"CLAUDE_CODE_PLUGIN_DIRS": "<ruta>/agentic-dojo-kit/panel"` (rutas absolutas; varias se separan con `:`).

Requisitos: Claude Code 2.1.332 o superior, `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` y teammates en proceso. Los
teammates que corren en paneles propios de tmux no se ven.

## Opciones

En el menú de configuración del plugin (`pluginConfigs` → `panel-paquete`):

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
actual. El panel la pide con `node scripts/estado.mjs huella` (en el cwd de la sesión, vía `$.process.run`) solo en el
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
node scripts/estado.mjs anti-slop --estado igual|bajó|subió
node scripts/estado.mjs huella        # imprime la huella actual del árbol (sale 1 si no hay)
```

- `modo`: `plan` con `--plan`, `todo` con todo, `parcial` con solo una lista de dominios, `diff` sin argumentos. Solo
  `plan` y `todo` valen para el cierre.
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
- QA reabre (`TaskUpdate status: in_progress`) la task que rechaza.
- El plan declara `Dominios: a, b · …` en el encabezado y, si difiere, en cada task.

## Desarrollo

```bash
claude plugin test panel        # tests del mod
claude plugin validate panel
node --test panel/scripts/estado.test.mjs
node panel/scripts/generar-aviso.mjs   # regenera assets/aviso.wav
```
