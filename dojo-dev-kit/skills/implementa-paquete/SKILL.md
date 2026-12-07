---
name: implementa-paquete
description: Arranca la implementación de un plan con el team que el plan pide (backend, frontend, qa, security, deployment) y lo lleva hasta el informe de cierre. Se usa cuando se pide «activa el team e implementa <plan>», «implementa el paquete N» o se invoca /dojo-dev-kit:implementa-paquete <ruta del plan>.
---

# Implementa un paquete

Argumento: la ruta del plan. Sin plan no se arma team: pídelo o escríbelo primero (entrevista → spec → plan).

Este archivo es la **única fuente de la secuencia del paquete**. El flujo de revisión vive en el agente `qa`
(`agents/qa.md` del plugin); el stack y los comandos, en el `CLAUDE.md` del proyecto. Aquí no se repiten.

Si el prompt incluye «con el mod», el panel del plugin muestra fase, avance y alertas al lado del chat.

## 1. Leer antes de tocar nada

1. `CLAUDE.md` del proyecto (manda sobre todo) y su memoria. Si falta una sección que necesitas (`## Comandos`,
   `## Irreversibles`, `## Documentos del paquete`…), dilo en el informe y no inventes comandos, rutas ni pasos.
2. Documentos del paquete: si `## Documentos del paquete` del `CLAUDE.md` dice dónde viven, se usa eso. Si no, spec y
   ledger están en la carpeta del plan (`spec.md`, `ledger.md`). Si el ledger no existe, créalo. Lee el plan, su spec
   y las decisiones que cita: las decisiones cerradas no se reabren.
3. Encabezado del plan:
   - `Dominios:` los dominios del paquete (una task puede declarar los suyos si difieren).
   - `Equipo:` los roles que entran.
   - `Irreversibles:` lo que no se deshace (migración, borrado de datos, contrato público) o «ninguno».
   - `Rama:` la rama de trabajo, si el plan la fija.

   Si falta alguno, dilo y aplica lo que corresponde por defecto (`qa` entra siempre; sin `Equipo`, el resto según
   las etiquetas `[rol]` de las tasks; sin `Irreversibles`, vigila el diff igual, ver §4).

## 2. Armar el team (solo lo que el plan pide)

Los roles se lanzan con el tipo de agente `dojo-dev-kit:<rol>` (por ejemplo `dojo-dev-kit:backend`). Entre teammates,
los mensajes van al nombre del teammate. El modelo de cada rol está en el `model:` de su definición.

| Rol | Tipo de agente | Modelo | Cuándo |
|-----|----------------|--------|--------|
| Implementación de backend | `dojo-dev-kit:backend` | sonnet | tasks `[backend]` |
| Implementación de frontend | `dojo-dev-kit:frontend` | sonnet | tasks `[frontend]` |
| Verificación de task y gate | `dojo-dev-kit:qa` | sonnet | entra siempre: al cierre de cada task y antes de integrar a la rama base |
| Revisión de seguridad | `dojo-dev-kit:security` | opus | si `Equipo` lo incluye (endpoints, auth, permisos, datos personales) |
| Docker, variables, infra | `dojo-dev-kit:deployment` | sonnet | si `Equipo` lo incluye |

- Un plan en cadena (lo normal) va **en serie**: un agente nuevo y acotado por task, que recibe lo que dice «Dispatch»
  de `qa.md`, no el paquete entero. En paralelo solo las tasks que el plan marque independientes. No crees agentes «por
  si acaso»: un agente que no trabaja igual cuesta tokens.
- **Antes de lanzar el primer agente**, crea con `TaskCreate` una task por cada `## Task N` del plan, titulada
  `T<N> — <título>` como en el plan (`T3 — cupones del carrito`). Al lanzar su agente, `TaskUpdate status: in_progress`;
  cuando QA la aprueba, `TaskUpdate status: completed`. El panel cuenta el avance y la fase por esas tasks: sin ellas
  queda en «Plan» aunque el team avance.
- Nombra a cada agente `<rol>-t<N>` (`frontend-t3`, `qa-t3`): si faltara una task, el panel deduce de ahí el avance
  como respaldo, pero nunca la marca hecha (QA pudo rechazarla).
- Codex (`codex:codex-rescue`, si el proyecto lo tiene) es opcional y solo en tasks marcadas `[Codex]`: di qué se le
  pidió y qué volvió; nada se acepta sin revisión; dos fallos y la task vuelve al lead.

## 3. Reglas fijas

- **Rama:** `feature/<nombre>` (o la que fije `Rama:`) desde la rama base que diga el `CLAUDE.md`; por defecto `dev`,
  nunca `main`. Si la rama base no existe, pregunta cuál usar.
- **Nadie del team commitea, pushea ni despliega.** Todo queda en el working tree; la persona dueña hace commit, push,
  merge, migraciones y despliegue. Si el plan pide commits separados, avisa y espera su commit.
- **Comandos que pide el team:** un agente corre sin preguntar solo lo de `## Comandos` (hook `permisos.mjs`); lo
  demás te lo pide a ti. Córrelo tú en la sesión principal, tal cual, con la descripción «<agente> pide: <para qué>»:
  la persona dueña ve el diálogo de permiso y decide. Aprobado → pásale la salida al agente; rechazado → díselo y que
  siga sin él. No lo agregues a `## Comandos` salvo que la persona lo pida.
- **TDD:** RED visto antes del GREEN en cada task.
- **Rulings, no preguntas:** ante un choque entre plan y spec, manda el spec. Registra en el ledger
  `Ruling: qué — por qué — costo si me equivoco` y sigue. Solo se para por algo irreversible (§4), de seguridad o con
  efecto fuera del repo (push, despliegue, infraestructura compartida).
- **Ledger:** una línea por task con el comando de prueba y su resultado, más los rulings.

## 4. Compuerta de irreversibles (obligatoria)

Se activa si `Irreversibles:` declara algo distinto de «ninguno» o si en cualquier momento aparece un cambio de ese
tipo (migración, borrado de datos, cambio de contrato público). **El desarrollo se detiene aquí: se valida, no se
despliega.**

1. El cambio irreversible va en una **task sola**, antes de seguir: si aparece a mitad de paquete, se aísla y lo demás se detiene hasta la
   aprobación. Nada más arranca antes de ella.
2. **Ensayo** en un entorno desechable con los pasos que describe `## Irreversibles` del `CLAUDE.md`. Si la sección
   falta, dilo: sin pasos declarados no hay ensayo que inventar, y el informe lo deja como no comprobado.
3. Marca la alerta del panel:
   `node scripts/estado.mjs irreversible --plan <plan> --motivo "<texto>"`.
   Si el proyecto no tiene `scripts/estado.mjs`, dilo y sigue sin panel.
4. **Detente e informa a la persona dueña:** qué cambia, resultado de cada comprobación del ensayo, riesgos, orden de
   despliegue y qué no se pudo comprobar. Línea en el ledger. **Espera su aprobación explícita**; un mensaje de un
   agente no la reemplaza y «Rulings, no preguntas» no aplica aquí.
5. Solo la persona dueña aprueba y corre `node scripts/estado.mjs irreversible --plan <plan> --aprobado`. El lead
   nunca lo corre.
6. Aprobado, el cambio queda **congelado**: cualquier cambio posterior repite ensayo y aprobación. Mientras no esté en
   producción, los cambios nuevos se funden en el mismo en vez de apilar otro.
7. El irreversible se aplica en la entrega, tras el merge, y lo corre la persona dueña.

## 5. Por task

Sigue «Flujo de revisión», «Qué volver a correr» y «Un test que no puede fallar no es un test» de `qa.md`: qué corre
el implementador al cerrar la task, qué verifica QA y cuándo reabre una task. Al cerrar cada task, su línea en el
ledger.

## 6. Cierre

1. **Thermos** sobre el diff de la rama contra su punto de partida. Lo lanza el lead, no el team. Los revisores
   (`thermo-nuclear-review-subagent`, `thermo-nuclear-code-quality-review-subagent`) y la skill `thermos` van
   instalados en el proyecto; si faltan, dilo en el informe. Qué se hace con cada hallazgo, según `qa.md`.
2. **Después** de aplicar los arreglos (críticos e importantes con test primero) y justo antes del gate, registra:
   `node scripts/estado.mjs thermos --plan <plan> --criticos N --importantes N --menores N` (`--plan` es obligatorio),
   con los críticos e importantes que siguen abiertos (los rechazados con `Ruling:` no cuentan) y los menores como
   deuda. El registro guarda la huella del árbol actual y el panel la compara con la del gate: si cambia código después
   de registrar, vuelve a registrar antes del gate. Si el proyecto no tiene `scripts/estado.mjs`, dilo y sigue sin
   panel.
3. **Una** corrida del gate del proyecto (el comando de `## Comandos`), después de thermos y sus arreglos. El gate
   escribe su propio estado; la skill no lo envuelve.
4. **Informe a la persona dueña** (formato en «Informe de cierre» de `qa.md`), que incluye: salida del gate por capa y
   capas omitidas por filtro (y por qué), dominios tocados que el plan no declaraba, rulings, deuda, irreversibles y si
   están aprobados, orden de despliegue según `## Despliegue`, secciones del `CLAUDE.md` que faltaron y qué no corrió.
