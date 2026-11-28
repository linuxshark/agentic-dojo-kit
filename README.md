# agentic-dojo-kit

Kit en construcción para trabajar con teams de agentes de Claude Code en cualquier repositorio.

> **Estado:** hoy el kit trae **una sola pieza: `panel/`**, un mod de Claude Code que muestra, al lado del chat, cómo
> va el team y te avisa cuando te toca intervenir. El gate, los agentes, la skill `implementa-paquete`, las
> plantillas y el ejemplo **todavía no existen**: están en diseño ([Hoja de ruta](#hoja-de-ruta)). Para usar el
> panel hoy, el gate, los agentes y la revisión los pones tú.

## Qué resuelve

Cuando un team de agentes implementa un paquete, el chat se llena rápido y es fácil perderse dos cosas:

- **¿Me necesitan?** Un agente espera un permiso, te hace una pregunta, hay un cambio irreversible por aprobar o ya
  toca commitear.
- **¿Van bien?** En qué fase está el paquete, cuántas tasks hay hechas por dominio, qué dijeron el gate y la
  revisión.

El panel responde las dos sin que tengas que leer el chat, y te avisa con toast, sonido y, si quieres, notificación
push.

```
Paquete: carrito · fase: Tasks                                       27:05
○ Plan │ ● Tasks │ ○ anti-slop │ ○ thermos │ ○ gate │ ○ Informe
⚠ Te necesitan: backend espera un permiso (Bash)
pagos    ███████░░░ 3/4   T1 ✓  T2 ✓  T3 ✓  T4 ⟳
correo   ██████████ 2/2   T5 ✓  T6 ✓
Agentes  ✻ backend (idle 4 min) · ✻ qa (idle 1 min)
Gate: sin veredicto · thermos: sin veredicto · anti-slop: igual
```

## Arquitectura

![Arquitectura del panel del paquete](docs/diagramas/arquitectura.png)

- El mod (`panel/`) observa la sesión de Claude Code a través de hooks: agentes, permisos, preguntas, tools y tasks.
  `register.tsx` es el único módulo con efectos. La lógica (modelo observado, lectura del plan, fase y alertas) vive
  en módulos puros y testeados.
- Lo que el mod no puede observar en vivo (veredicto del gate, resultado de la revisión, cambios irreversibles) lo
  lee de `.claude/estado-paquete.json`. Ese archivo lo escribe **solo** `estado.mjs`, que llama el gate de tu
  proyecto, sea cual sea su stack.
- Un veredicto ausente se dibuja `sin veredicto`, nunca verde. «Te toca commitear» exige que el gate esté verde, que
  la revisión no tenga problemas abiertos y que la huella del árbol coincida con la de ambos veredictos.

La versión interactiva del diagrama está en [`docs/diagramas/arquitectura.html`](docs/diagramas/arquitectura.html)
(descárgala y ábrela en el navegador). Se genera con [archify](https://github.com/tt-a1i/archify) a partir de
[`arquitectura.json`](docs/diagramas/arquitectura.json).

## Requisitos

- Claude Code 2.1.332 o superior.
- `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` y teammates en proceso (los que corren en paneles propios de tmux no se
  ven).
- Node 22 o superior para `estado.mjs` (sin dependencias npm).

## Integrarlo en tu repositorio

El kit no se copia entero a tu proyecto. El mod se carga desde este repo y en tu repo solo vive `estado.mjs`.

### 1. Clona el kit y carga el mod

```bash
git clone https://github.com/linuxshark/agentic-dojo-kit.git
```

- Para una sesión: `claude --plugin-dir <ruta>/agentic-dojo-kit/panel`
- Para siempre (recomendado): en `~/.claude/settings.json`, dentro de `env`:

  ```json
  "CLAUDE_CODE_PLUGIN_DIRS": "<ruta absoluta>/agentic-dojo-kit/panel"
  ```

  Si cargas varios mods, separa las rutas con `:`.

Instalado, el mod está **apagado**: tus sesiones funcionan igual que antes.

### 2. Copia `estado.mjs` a tu proyecto

```bash
cp <ruta>/agentic-dojo-kit/panel/scripts/estado.mjs scripts/estado.mjs
echo ".claude/estado-paquete.json" >> .gitignore
```

Puedes copiar también `estado.test.mjs` para correrlo en tu CI. Si actualizas el kit, vuelve a copiar el archivo.

### 3. Llámalo desde tu gate

Tu gate (un script de bash, un `Makefile`, un job de CI…) avisa al panel en cada etapa. Un fallo de `estado.mjs`
nunca debe cambiar el resultado del gate, así que termina cada llamada con `|| true`:

```bash
node scripts/estado.mjs gate-inicio --modo plan --plan docs/carrito/plan.md || true

node scripts/estado.mjs gate-capa --id unit --nombre "tests unitarios" --estado corriendo || true
npm test && r=verde || r=roja
node scripts/estado.mjs gate-capa --id unit --nombre "tests unitarios" --estado "$r" || true

node scripts/estado.mjs gate-fin --estado verde || true   # o rojo
```

Después de la revisión de código, el lead registra el resultado:

```bash
node scripts/estado.mjs thermos --plan docs/carrito/plan.md --criticos 0 --importantes 0 --menores 2
```

`--modo` vale `plan`, `todo`, `diff` o `parcial`; solo `plan` y `todo` habilitan el commit. Un `--plan` distinto del
guardado reinicia el archivo, así que los paquetes no se mezclan. El contrato completo (todos los subcomandos, el
formato del JSON y la variable `ESTADO_PAQUETE`) está en [`panel/README.md`](panel/README.md#archivo-de-estado).

### 4. Escribe el plan con las convenciones que el panel lee

```markdown
# Carrito · Plan

Dominios: pedidos, pagos · Equipo: backend, frontend

## Task 1 — Calcular el total [backend]

## Task 2 — Mensajes de confirmación [backend]

Dominios: correo
```

- El encabezado declara `Dominios: a, b · …`. Una task que toca otros dominios los declara en su propia línea.
- El team titula sus tasks `T<N> — …`, igual que «## Task N» del plan. Las demás se cuentan como «sin dominio».
- Cuando QA rechaza una task, la reabre con `TaskUpdate status: in_progress`. Si una task se reabre dos veces, el
  panel avisa.

### 5. Enciéndelo

Termina el prompt con la frase exacta **«con el mod»**:

```
activa el team e implementa docs/carrito/plan.md con el mod
```

O usa `/panel on`. Se apaga con `/panel off` o al cerrar la sesión. El plan en curso se toma de la ruta `.md` del
prompt.

## Ciclo de trabajo que el panel supone

Estas son las fases que el panel dibuja. El kit no trae todavía los agentes, la skill ni el gate que las ejecutan:
hoy salen de tu propia configuración de Claude Code y de tu proyecto.

1. **Plan:** la persona dueña aprueba un plan con tasks, dominios y equipo.
2. **Tasks:** el lead activa el team; cada agente toma sus tasks y QA revisa.
3. **Revisión:** anti-slop (opcional) y thermos revisan el cambio; el lead registra el resultado con `estado.mjs`.
4. **Gate:** corre las capas del proyecto y escribe su veredicto.
5. **Informe:** con gate verde vigente y revisión sin problemas abiertos, el panel avisa «te toca commitear». La
   persona dueña revisa y commitea.

thermos y anti-slop son herramientas de terceros. El kit no las redistribuye.

## Opciones del mod

En la configuración del plugin (`panel-paquete`):

| Opción | Defecto | Qué hace |
|---|---|---|
| `push` | `false` | Además del toast y el sonido, manda una notificación push (app de Claude) en los avisos importantes |
| `umbralInactividadMin` | `10` | Minutos sin actividad de un agente antes de avisar |

## Desarrollo

```bash
claude plugin test panel                    # tests del mod
claude plugin validate panel
node --test panel/scripts/estado.test.mjs   # tests de estado.mjs
node panel/scripts/generar-aviso.mjs        # regenera panel/assets/aviso.wav
```

## Hoja de ruta

En diseño, todavía no incluido:

- Motor del gate en Node (`scripts/gate.mjs`) que lee las capas desde JSON y selecciona qué correr según los dominios
  del plan y del diff. Un archivo sin dominio corre todo.
- Agentes genéricos (backend, frontend, qa, security, deployment y revisores) y la skill `implementa-paquete`.
- Hook que bloquea `git commit`, `git push` y despliegues hechos por agentes.
- Plantillas de spec, plan y ledger, un ejemplo mínimo en Node puro y el workflow de CI.

## Licencia

[MIT](LICENSE)
