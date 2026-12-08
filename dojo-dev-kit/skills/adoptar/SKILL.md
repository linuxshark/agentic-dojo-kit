---
name: adoptar
description: Adopta dojo-dev-kit en el repo actual. Detecta el stack, recomienda solo lo que corresponde (con la fuente de cada herramienta), pregunta en una tanda y ejecuta lo aceptado sin tocar nada sin confirmación. Se usa con /dojo-dev-kit:adoptar, «adopta el kit» o «instala dojo-dev-kit en este repo». Repetida en un repo adoptado, solo ofrece lo que cambió.
---

# Adoptar dojo-dev-kit

Este archivo es la **única fuente del procedimiento de adopción**. Qué se recomienda según el stack vive en
`scripts/recomendaciones.json` del plugin (el detector lo aplica); las fuentes de terceros, en la tabla «Créditos» del
README del kit. Aquí no se repiten.

Reglas que valen en todos los pasos:

- **Nada se escribe ni se instala sin una respuesta explícita** de la persona en el paso 3 (o en la confirmación del
  diff, paso 5). Sin respuesta, no se hace.
- **Nunca se sobrescribe** una sección existente del `CLAUDE.md` ni un archivo distinto que el proyecto ya tenga sin
  mostrar el diff y recibir un sí.
- Nadie commitea: los cambios quedan en el working tree y el informe dice qué commitear.
- Si un script sale con error, se para ese punto, se muestra el mensaje y se sigue con lo demás. No se improvisa un
  reemplazo.

## Rutas

- `<plugin>`: la carpeta del plugin. Es la carpeta base de esta skill (la que Claude Code indica al cargarla, «Base
  directory for this skill») subiendo dos niveles: `<skill>/../../`. Comprueba que existe
  `<plugin>/scripts/detectar.mjs`; si no, para y dilo.
- `<raiz>`: la raíz del repo (`git rev-parse --show-toplevel`; sin git, el directorio de trabajo). Todos los comandos
  se corren desde `<raiz>` y todas las rutas de proyecto son relativas a ella.

## 1. Detectar

```bash
node "<plugin>/scripts/detectar.mjs" "<raiz>" --json
```

No ejecuta nada del proyecto ni usa la red. Guarda el JSON: es la base de todo lo que sigue. Lee además, si existe,
`CLAUDE.md` (sus encabezados `## `).

## 2. Resumir y calcular lo pendiente

Corre `node "<plugin>/scripts/detectar.mjs" "<raiz>" --resumen` y pega su salida **tal cual**, sin retocarla, en un
bloque de código, antes de preguntar nada: el aspecto del resumen lo fija el script, no tu redacción. Esa salida ya trae
stack, gestores, linters, estado del kit, recomendaciones (con su fuente), lo que se copiará y los choques. Si hay
`noReconocido`, el script lo añade al final. La skill no añade, quita ni reescribe recomendaciones: qué se recomienda vive
solo en `recomendaciones.json` del plugin. Los comandos encontrados (`comandos` del JSON del paso 1) no se muestran ahí;
úsalos solo para rellenar `## Comandos`. Si `lenguajes` está vacío, dilo: «stack no reconocido».

Lo **pendiente** (lo único que se ofrece) es exactamente:

- cada entrada de `recomendaciones`;
- el marcador `.claude/dojo/`, si `kit.adoptado` es `false`;
- cada copia de `kit.copias` cuyo `estado` no sea `al-dia` (`falta`, `vieja`, `sin-version`);
- las secciones que falten en el `CLAUDE.md` de `## Stack`, `## Comandos`, `## Despliegue`, `## Archivos sensibles`,
  `## Irreversibles`, `## Documentos del paquete`;
- los choques de `kit.choques` (solo se explican, paso 6).

Una copia `al-dia` con marca de una versión anterior no es pendiente: se menciona («contenido igual, marca vieja») y
su marca se actualiza solo si la persona lo pide. Para cada copia `sin-version` o `vieja`, muestra el diff
(`git diff --no-index -- <copia> <plugin>/<origen>`) **antes** de preguntar: reemplazarla descarta lo que el proyecto
le cambió.

Si no hay nada pendiente, dilo («el kit está al día en este repo») y termina.

## 3. Preguntar en una tanda

Una sola llamada a `AskUserQuestion` con `multiSelect: true`, agrupando lo pendiente en hasta cuatro preguntas (por
ejemplo: «Kit» — marcador y copias; «thermos» — skills y revisores; «Máquina» — una opción por `maquina:<id>`;
«CLAUDE.md» — borrador de las secciones que faltan). Cada opción dice qué escribe y dónde, y la máquina lleva su fuente.
Solo se ejecuta lo marcado. Si la persona no marca nada, no se hace nada y se pasa al informe.

Esta tanda decide **qué** se hace. Lo que el detector no puede saber del proyecto se pregunta después, en la
entrevista del paso 5, y solo si se aceptó el borrador del `CLAUDE.md`.

`AskUserQuestion` admite de 2 a 4 opciones por pregunta y hasta 4 preguntas:

- **Agrupa.** Varias copias o revisores van como una sola opción («todas las copias» con la lista dentro) y el
  marcador `.claude/dojo/` como otra aparte; no una opción por archivo.
- **Más de 4 opciones** en un tema (por ejemplo, muchas máquinas): reparte en preguntas distintas dentro de la misma
  llamada; si no caben en 4 preguntas, lo que sobra se ofrece en una segunda llamada tras la primera respuesta.
- **Una sola opción:** añade «no, gracias» como segunda para llegar a 2.

## 4. Ejecutar lo aceptado

En este orden, diciendo cada paso antes de darlo.

### Marcador

```bash
mkdir -p .claude/dojo
```

Activa el hook de protección del plugin en este repo (bloquea commit, push y despliegues hechos desde Claude Code).

### Copias con versión

Las fuentes copiables son `FUENTES_COPIABLES` de `<plugin>/scripts/copias.mjs` (estado.mjs, trinquete.mjs y los
revisores). Aquí solo se copian `scripts/estado.mjs` y, si se aceptó thermos o ya existen, los revisores de thermos;
`scripts/trinquete.mjs` se copia únicamente dentro de «Máquina y trinquete», nunca por la pregunta «Kit» (sin
`.claude/dojo/trinquete.json`, `qa` lo daría por la máquina y quedaría en rojo). Cada copia se escribe con la marca `dojo-dev-kit <versión>` de `conMarca`, nunca con `cp`:

```bash
node --input-type=module -e '
import { pathToFileURL } from "node:url";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
const [plugin, raiz, ...destinos] = process.argv.slice(1);
const { FUENTES_COPIABLES, conMarca, versionPlugin } = await import(pathToFileURL(join(plugin, "scripts/copias.mjs")));
for (const f of FUENTES_COPIABLES.filter((f) => destinos.includes(f.destino))) {
  const destino = join(raiz, f.destino);
  mkdirSync(dirname(destino), { recursive: true });
  writeFileSync(destino, conMarca(readFileSync(join(plugin, f.origen), "utf8"), versionPlugin(), f.tipo));
  console.log(`+ ${f.destino}`);
}' "<plugin>" "<raiz>" scripts/estado.mjs
```

(Los argumentos finales son los `destino` aceptados.) Con `scripts/estado.mjs`, añade `.claude/estado-paquete.json` a
`.gitignore` si no está.

### thermos

Si se aceptó la recomendación `thermos`:

```bash
node "<plugin>/scripts/instalar-thermos.mjs" "<raiz>"
```

Clona la fuente original (la `fuente` de la recomendación) en un temporal, copia las tres skills a
`.claude/skills/`, copia los revisores a `.claude/agents/` (solo si faltan o están al día; si existen distintos, avisa
y no los toca) y añade `.claude/skills/thermo*` al `.gitignore`. Si sale con error (por ejemplo, rutas que ya no
existen en la fuente), para aquí y muestra el mensaje. Con thermos `global`, no se instala: solo se copian los
revisores si se aceptaron (sección anterior).

### Máquina y trinquete

Para cada recomendación `maquina:<id>` aceptada:

1. Haz lo que dice su `accion`. Si la recomendación trae `crear` (`{ruta, contenido}`; golangci-lint sin instalar),
   muestra como diff ese archivo con su contenido exacto, escríbelo en `<raiz>/<ruta>` solo si la persona acepta y no
   pises uno que ya exista. Nunca ejecutes nada para detectar o probar un linter: el detector lo reconoce por su
   config (`.golangci.*`, `ruff.toml`, `[tool.ruff]`…) o por declararlo en las dependencias. Si pide una skill (por ejemplo `install-anti-slop`) y está disponible en la sesión,
   invócala; si no, muestra el comando que trae la `accion` y pide a la persona que lo corra. Si pide instalar un
   linter, muestra el comando y no lo corras: lo instala la persona.
2. Vuelve a correr `detectar.mjs --json` (paso 1): el linter instalado aparece ahora en `linters` con su `donde` (con
   `config` en `null` si solo está declarado como dependencia). Si
   no aparece, deja la máquina pendiente en el informe y no escribas nada del trinquete.
3. Copia `scripts/trinquete.mjs` con marca (sección «Copias con versión») si no está al día.
4. Añade a `.claude/dojo/trinquete.json` un objetivo por cada carpeta donde `linters` tenga el linter de la
   recomendación (su campo `linter`, no lo saques del texto de `accion`), con su `donde` (sin barra final, `.` para la raíz). Si el archivo ya existe, solo se añaden objetivos; nunca se quitan.
   Muestra el diff.

   ```json
   { "objetivos": [{ "linter": "oxlint", "donde": "." }] }
   ```

5. Corre, **diciéndolo** («fijo la deuda heredada como baseline; desde aquí ningún diagnóstico nuevo pasa»):

   ```bash
   node scripts/trinquete.mjs --actualizar
   ```

   Si sale 0, queda escrito `.claude/dojo/trinquete-baseline.json`. Si sale distinto de 0, **retira** los objetivos
   que añadiste en el punto 4 (o borra el archivo si lo creaste), muestra el mensaje y deja la máquina pendiente en el
   informe: nunca queda configurado un objetivo que no corrió.

Para `trinquete:baseline` aceptada: corre lo que dice su `accion` y, si no sale 0, muestra el mensaje.

## 5. Borrador del `CLAUDE.md`

Solo para las secciones que **faltan**. Las existentes no se tocan, aunque estén incompletas.

### Entrevista

Antes de redactar, pregunta lo que el detector no sabe, para que el borrador salga con contenido y no solo con
huecos. Solo entran las secciones que faltan entre `## Despliegue`, `## Archivos sensibles`, `## Irreversibles` y
`## Documentos del paquete` (`## Stack` y `## Comandos` salen de la detección). Si no falta ninguna, sáltala.

1. **Prepara las propuestas leyendo, sin ejecutar nada del proyecto.** Mira `git ls-files` y los archivos que nombra:
   despliegue (`Dockerfile`, `fly.toml`, `vercel.json`, `*.tf`, `app.yaml`, workflows de CI que despliegan),
   sensibles (`.env.example`, carpetas de auth, migraciones, contratos de API, config del gate), irreversibles (carpetas
   de migraciones, scripts de borrado o seed) y documentos (`docs/`, rama por defecto de `git symbolic-ref
   refs/remotes/origin/HEAD`). Cada propuesta dice de qué archivo sale. Lo que no se ve en el repo no se propone.
2. **Una sola llamada a `AskUserQuestion`**, una pregunta por sección que falta (hasta cuatro, se ven como pestañas).
   Cada pregunta dice en su texto lo que encontraste («hay `fly.toml` y un workflow `deploy.yml`») y trae:
   - primero la propuesta que sale del repo, con «(Recomendado)» al final de su etiqueta y, en la descripción, el
     contenido que escribiría;
   - si hay una alternativa real en el repo (otro entorno, otra carpeta), como segunda opción;
   - «No aplica a este proyecto» (por ejemplo, sin despliegue);
   - «No sé, elige tú»: escribe la recomendada marcada con `<!-- supuesto: revisar -->` y lo dice en el informe.

   Sin propuesta para una sección (nada en el repo), la pregunta ofrece «No aplica» y «Lo completo yo» (queda
   `<!-- completar -->`); la persona puede escribir la respuesta con «Other».
3. **Respuestas → borrador.** Una opción elegida o el texto libre rellena la plantilla de esa sección; «No aplica» deja la
   sección con una línea `No aplica: <motivo>` (los agentes no la confunden con una sección que falta). Nada se inventa
   fuera de lo respondido: el resto de huecos queda con `<!-- completar -->`.

La entrevista no escribe nada: lo que responde la persona solo cambia el borrador, que se muestra como diff abajo.

### Redacción

- `## Stack`: lenguajes, frameworks (con carpeta), gestores y linters detectados; lo demás con `<!-- completar -->`.
- `## Comandos`: un bloque `bash` con los comandos detectados, escritos como se invocan según su origen
  (`package.json` → `<gestor> run <nombre>`, con `npm` si no hay gestor; `Makefile` → `make <objetivo>`; `justfile` →
  `just <receta>`; `Taskfile.yml` → `task <tarea>`; scripts de `pyproject.toml` → su nombre), con el comando literal
  como comentario. Añade `node scripts/trinquete.mjs` si el trinquete quedó configurado. Nada que no salga de la detección:
  lo que falta (gate, tests por dominio) va con `<!-- completar -->`. Los de test y lint terminan en ` …` (aceptan
  argumentos, como un archivo); los demás van tal cual. Es lo que los agentes corren sin preguntar (hook
  `permisos.mjs`, ver el README del plugin), y solo cuenta una vez commiteado.
- `## Despliegue`, `## Archivos sensibles`, `## Irreversibles`, `## Documentos del paquete`: la plantilla de
  `docs/adoptar.md` del kit, rellena con las respuestas de la entrevista y `<!-- completar -->` en lo que quede.

Las secciones nuevas se añaden al final del archivo (o crean `CLAUDE.md` si no existe). Muestra el diff completo y
escribe solo si la persona dice que sí.

## 6. Choques

Por cada entrada de `kit.choques`, explica qué pasa y las dos salidas. No borres ni deshabilites nada sola.

- **`skill` `implementa-paquete` local** (`.claude/skills/implementa-paquete/`): con la del plugin conviven dos skills
  con el mismo propósito y la local se queda vieja. Salidas: (a) migrar: pasar lo propio del proyecto al `CLAUDE.md` o
  a `.claude/dojo/<rol>.md` y borrar la carpeta local; (b) seguir con la local y deshabilitar el plugin en este repo:

  ```bash
  claude plugin disable dojo-dev-kit@agentic-dojo-kit --scope local
  ```

- **`agente` con el nombre de un rol del plugin** (`.claude/agents/<rol>.md`): no rompe nada (los del plugin se llaman
  `dojo-dev-kit:<rol>`) pero confunde. Salidas: (a) migrar lo propio al `CLAUDE.md` o a `.claude/dojo/<rol>.md` y
  borrar el local; (b) conservarlo, sabiendo que la skill `implementa-paquete` lanza siempre los del plugin.

## 7. Informe

Muestra el informe en un bloque de código con el mismo estilo del resumen (cabecera `dojo-dev-kit · adopción`, línea de
`─`, sin colores) y una línea por paso con `✓` (hecho) o `✗` (falló o no se aceptó):

- **Hecho:** cada paso ejecutado (`✓`), con los archivos escritos.
- **Pendiente:** lo no aceptado, lo que falló (con su mensaje), lo que la persona debe correr (una skill o un linter que
  pide la `accion`) y las secciones del `CLAUDE.md` con `<!-- completar -->` o `<!-- supuesto: revisar -->` (lo
  que se eligió por «No sé, elige tú»).
- **Qué commitear:** `.claude/dojo/` (incluidos `trinquete.json` y `trinquete-baseline.json`), las copias de
  `scripts/`, `.claude/agents/thermo-*.md`, `.gitignore` y `CLAUDE.md`, según lo que se hizo. Las skills de thermos
  (`.claude/skills/thermo*`) quedan ignoradas por git para no versionar código de terceros sin que el proyecto lo
  decida; para versionarlas, quitar esa línea del `.gitignore`.
- **Fuentes** de lo instalado o recomendado: la `fuente` de cada recomendación (tabla «Créditos» del README del kit).

Repetida en un repo ya adoptado, la skill vuelve al paso 1 y solo ofrece lo pendiente: lo que el detector siga
recomendando, copias viejas o sin versión y secciones que sigan faltando.
