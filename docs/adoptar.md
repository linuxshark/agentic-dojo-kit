# Adoptar `dojo-dev-kit` en tu proyecto

Adoptar el kit es instalar el plugin y escribir la configuración de tu proyecto. No se edita nada del plugin: lo que
cambia de un proyecto a otro (stack, comandos, despliegue) vive en tu repo, y una actualización del marketplace llega a
todos los proyectos a la vez.

## Con la skill (recomendado)

Instala el plugin (§1) y, en una sesión de Claude Code abierta en tu repo:

```
/dojo-dev-kit:adoptar
```

(o «adopta el kit», «instala dojo-dev-kit en este repo»). La skill detecta el stack de tu repo sin ejecutar nada
de él, te resume lo que encontró y recomienda solo lo que corresponde, cada cosa con su fuente original: thermos si
falta y «la máquina» según el stack, con su trinquete. Te pregunta en una sola tanda, ejecuta solo lo que aceptas,
propone las secciones del `CLAUDE.md` que te faltan (sin tocar las que ya tienes) y termina con un informe de qué
hizo y qué commitear. Repetida en un repo ya adoptado, solo ofrece lo que cambió. El procedimiento completo está en
la propia skill: [`dojo-dev-kit/skills/adoptar/SKILL.md`](../dojo-dev-kit/skills/adoptar/SKILL.md).

«La máquina» queda configurada en `.claude/dojo/trinquete.json` y la corre `scripts/trinquete.mjs` (copiado al
proyecto). Uso, linters soportados y códigos de salida: [«Scripts» del README del
plugin](../dojo-dev-kit/README.md#scripts).

## Sin la skill

Resumen del procedimiento manual (lo mismo que hace la skill, a mano):

1. Instala el plugin.
2. Crea `.claude/dojo/` en la raíz del proyecto.
3. Escribe las seis secciones del `CLAUDE.md` que leen los agentes.
4. Copia `scripts/estado.mjs` (si quieres el panel).
5. Instala thermos y sus dos revisores (opcional).
6. Si ya tenías agentes propios en `.claude/agents/`, limpia los que se solapan.

## 1. Instalar

En una sesión de Claude Code:

```
/plugin marketplace add linuxshark/agentic-dojo-kit
/plugin install dojo-dev-kit@agentic-dojo-kit
```

Desde la terminal, sin abrir una sesión:

```bash
claude plugin marketplace add linuxshark/agentic-dojo-kit
claude plugin install dojo-dev-kit@agentic-dojo-kit
```

Para actualizar: `/plugin marketplace update agentic-dojo-kit`.

Para desarrollar el kit, carga la carpeta del plugin desde un clon sin instalarla:

```bash
claude --plugin-dir <ruta>/agentic-dojo-kit/dojo-dev-kit
```

Lo que trae:

| Pieza | Cómo se usa |
|---|---|
| Agentes `backend`, `frontend`, `qa`, `security`, `deployment` | Tipo de agente `dojo-dev-kit:<rol>` (siempre con prefijo) |
| Skill `implementa-paquete` | «activa el team e implementa <plan>» o `/dojo-dev-kit:implementa-paquete <plan>` |
| Skill `adoptar` | «adopta el kit» o `/dojo-dev-kit:adoptar` |
| Panel del paquete | «… con el mod» al final del prompt, o `/panel on` / `/panel off` |
| Hook de protección | Automático en proyectos con `.claude/dojo/` (ver §2) |

No hay agente «lead»: el lead es tu sesión principal, guiada por la skill.

### Dónde queda el plugin (`<ruta del plugin>`)

Los pasos 4 y 5 copian archivos del plugin a tu proyecto. En esta guía, `<ruta del plugin>` es la carpeta que contiene
`scripts/estado.mjs` y `extras/thermos/`. Hay dos formas de tenerla:

- **Instalado por marketplace:** Claude Code guarda una copia en
  `~/.claude/plugins/cache/agentic-dojo-kit/dojo-dev-kit/<versión>/` (por ejemplo `…/dojo-dev-kit/0.3.0/`). La ruta
  exacta es el campo `installPath` de `~/.claude/plugins/installed_plugins.json`:

  ```bash
  node -e 'const f=require("os").homedir()+"/.claude/plugins/installed_plugins.json";
  console.log(require(f).plugins["dojo-dev-kit@agentic-dojo-kit"][0].installPath)'
  ```

  Si usas `CLAUDE_CONFIG_DIR`, cambia `~/.claude` por esa carpeta. La versión cambia al actualizar el plugin: vuelve a
  mirar la ruta antes de copiar.
- **Desde un clon** (también sirve si no quieres buscar en la caché):

  ```bash
  git clone https://github.com/linuxshark/agentic-dojo-kit.git
  ```

  y `<ruta del plugin>` es `agentic-dojo-kit/dojo-dev-kit`.

Requisitos: Claude Code 2.1.332 o superior, `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` y teammates en proceso (los que
corren en paneles propios de tmux no se ven en el panel). Node 22 o superior para los scripts y el hook.

## 2. Crear `.claude/dojo/`

La carpeta marca el proyecto como adoptado. Puede quedar vacía:

```bash
mkdir -p .claude/dojo
```

**El hook de protección solo actúa si existe `.claude/dojo/`** en la raíz git del directorio de trabajo (o en el
directorio de trabajo si no hay git). En un proyecto sin la carpeta deja pasar todo. En un proyecto adoptado aplica a
toda sesión, también a la principal, y también si trabajas desde una subcarpeta.

El hook bloquea, aunque vayan encadenados (`&&`, `;`, `|`) o con variables delante (`FOO=1 git commit`):

```
git commit · git push · git tag · gh pr create · gh pr merge · gh release · npm publish · docker push
kubectl apply · terraform apply · gcloud run deploy · firebase deploy · vercel --prod · fly deploy
```

La lista completa de 14 comandos está en el README del plugin.

Es una red contra descuidos, no una barrera. Quedan fuera de su alcance las formas indirectas (`sh -c`, `xargs`,
alias, `$(…)`, `(…)`, `env …`, `command …`, `git --no-pager …`) y las rutas absolutas como `/usr/bin/git`. Bloquea de
más en heredocs y comentarios que contengan el comando, y en lecturas como `git tag -l` o `gh release list`; si
molesta, usa `quitar` en `proteger.json`.

### `proteger.json` (opcional)

`.claude/dojo/proteger.json` amplía, recorta o desactiva la lista:

```json
{
  "desactivado": false,
  "agregar": ["make deploy", "helm upgrade"],
  "quitar": ["git tag"]
}
```

- Las tres claves son opcionales. `agregar` y `quitar` son listas de comandos tal como se escriben (las palabras del
  principio del comando, tras `VAR=valor`; para git, tras `git` y sus opciones `-C`/`-c`).
- Si el archivo no se puede leer o tiene tipos malos, se usa la lista por defecto y se avisa por stderr. Nunca se
  desactiva por error.

### Permisos de los agentes

Un agente del team corre sin preguntar solo lo que declara `## Comandos` (más una base de solo lectura); lo demás se lo
pide al lead, que lo corre en tu sesión principal y ahí lo apruebas o rechazas. Por eso conviene que `## Comandos`
tenga los comandos de test, lint y gate tal como se escriben, y commiteado: solo cuenta el `CLAUDE.md` de `HEAD`. Una
línea vale tal cual; termínala en ` …` si debe aceptar argumentos (`npm test …`). Detalle y `permisos.json` en el
README del plugin.

### Notas por rol (opcional)

`.claude/dojo/<rol>.md` (`backend.md`, `frontend.md`, `qa.md`, `security.md`, `deployment.md`): lo que solo le importa
a un rol. Cada agente lo lee después del `CLAUDE.md`. Ejemplos: el checklist de seguridad propio del proyecto, sus
excepciones aceptadas y su deuda conocida en `security.md`; la arquitectura de despliegue en `deployment.md`. Lo común
a varios roles va en el `CLAUDE.md`.

### Commits de la persona dueña

Nadie del team commitea, pushea ni despliega: los cambios quedan en el working tree y los commits los haces tú.
**Commitea desde tu propia terminal**, fuera de Claude Code. Si pruebas `!git commit` dentro de la sesión y el hook lo
bloquea, usa la terminal. Desactivar el hook no es la vía normal.

## 3. Secciones del `CLAUDE.md`

Los agentes y la skill leen estas secciones del `CLAUDE.md` de tu proyecto, con estos nombres exactos. El stack y los
comandos se escriben **solo** aquí. Si falta una sección, el agente lo dice en su informe y no inventa comandos, rutas
ni pasos.

| Sección | La leen | Qué va |
|---|---|---|
| `## Stack` | backend, frontend, security | Runtime, frameworks, base de datos, validación, auth, tests |
| `## Comandos` | todos y la skill | Tests (suite, un archivo, por dominio), typecheck, lint, gate, levantar el entorno, auditoría de dependencias, la máquina si existe |
| `## Despliegue` | deployment, security, qa | Servicios, entornos, orden, comandos de despliegue y de verificación de solo lectura |
| `## Archivos sensibles` | todos | Contrato de datos, auth, cabeceras, CSP, configuración del gate, dónde viven los secretos (no sus valores) |
| `## Irreversibles` | backend, deployment, qa y la skill | Cómo se ensaya una migración o un borrado de datos en un entorno desechable |
| `## Documentos del paquete` | qa y la skill | Dónde viven spec, plan y ledger, y la rama base |

Plantilla (rellena y borra lo que no aplique):

````markdown
## Stack

- Runtime: Node 22
- Backend: <framework>, <base de datos>, <validación>, <auth>
- Frontend: <framework>, <estilos>, <librería de UI>
- Tests: <unitarios>, <E2E>

## Comandos

```bash
<comando>                      # tests, suite completa
<comando> <archivo>            # tests, un archivo
<comando>                      # typecheck
<comando>                      # lint
<comando>                      # gate del proyecto (el que corre antes de commitear)
<comando>                      # levantar el entorno local
```

Tests por dominio: carrito → `<comando>`, pagos → `<comando>`.

## Despliegue

- Servicios y entornos: <lista>
- Orden de despliegue: <migraciones → backend → frontend>
- Verificación de solo lectura: `<comando>`

## Archivos sensibles

- `<ruta>`: contrato de datos
- `<ruta>`: auth y sesión
- `<ruta>`: configuración del gate
- Secretos: viven en <gestor>; nunca en el repo

## Irreversibles

Ensayo de una migración: `<pasos para levantar una base desechable, aplicar y comprobar>`.

## Documentos del paquete

- Spec, plan y ledger: `docs/<feature>/spec.md`, `plan.md`, `ledger.md`
- Rama base: `dev`
````

Si no escribes `## Documentos del paquete`, la skill busca spec y ledger en la carpeta del plan y crea el ledger si no
existe. Sin rama base declarada, usa `dev` (nunca `main`) y pregunta si no existe.

## 4. Copiar `estado.mjs` (para el panel)

El panel lee `.claude/estado-paquete.json`, que escribe **solo** `scripts/estado.mjs`. La skill, tu gate y el panel
(que pide la huella del árbol con `node scripts/estado.mjs huella`) usan la copia de tu proyecto. Copia el archivo
desde `<ruta del plugin>` ([dónde queda](#dónde-queda-el-plugin-ruta-del-plugin)):

```bash
cp <ruta del plugin>/scripts/estado.mjs scripts/estado.mjs
echo ".claude/estado-paquete.json" >> .gitignore
```

Puedes copiar también `estado.test.mjs` para tu CI. Si actualizas el kit, vuelve a copiar el archivo. Copiado con
`cp`, el archivo no lleva la marca `// dojo-dev-kit <versión>`: la skill lo verá «sin versión» y ofrecerá
reemplazarlo mostrando el diff. Sin
`scripts/estado.mjs`, la skill lo dice y sigue sin panel.

Cómo llamarlo desde tu gate y el contrato completo: [`dojo-dev-kit/README.md`](../dojo-dev-kit/README.md#archivo-de-estado).

## 5. thermos y sus revisores (opcional)

thermos y anti-slop son de terceros (fuentes en [Créditos](../README.md#créditos)): el kit no los redistribuye, los instalas tú. La skill lanza thermos al cierre del
paquete; si no lo tienes, lo dice en el informe.

thermos pide sus dos revisores por nombre simple (`thermo-nuclear-review-subagent`,
`thermo-nuclear-code-quality-review-subagent`), y un agente de plugin solo se resuelve con prefijo (`dojo-dev-kit:…`).
Por eso los revisores no van en `agents/` del plugin: cópialos a tu proyecto desde `<ruta del plugin>`
([dónde queda](#dónde-queda-el-plugin-ruta-del-plugin)):

```bash
mkdir -p .claude/agents
cp <ruta del plugin>/extras/thermos/*.md .claude/agents/
```

Para instalar las skills de thermos dentro del proyecto desde su fuente (también copia los revisores y añade
`.claude/skills/thermo*` al `.gitignore`):

```bash
node <ruta del plugin>/scripts/instalar-thermos.mjs .
```

## 6. Migrar un `.claude/agents/` existente

Si tu proyecto ya tenía agentes propios (`qa.md`, `backend.md`…), no chocan con los del plugin: los del plugin se
llaman `dojo-dev-kit:<rol>` y la skill lanza siempre esos. Pero tener dos `qa` distintos confunde (a ti y al lead
cuando lanza un agente a mano), y la copia local se queda vieja.

1. Pasa lo propio del proyecto que tenían tus agentes (comandos, versiones, rutas, checklist) a las secciones del
   `CLAUDE.md` o a `.claude/dojo/<rol>.md`.
2. Borra de `.claude/agents/` los agentes con el mismo nombre que los del plugin.
3. Conserva los que no tienen equivalente en el plugin, como los revisores de thermos.
