<p align="center">
  <a href="README.md">🇪🇸 Español</a> · <b>🇬🇧 English</b>
</p>

<p align="center">
  <img src="docs/assets/dojo-ninja.svg" alt="dojo-dev-kit mascot: Clawd, the Claude Code mascot, dressed as a ninja in pixel art" width="180">
</p>

<h1 align="center">agentic-dojo-kit</h1>

<p align="center">
  A kit for working with Claude Code agent teams in any repository.<br>
  <a href="https://linuxshark.github.io/dojo/">Kit portal</a> ·
  <a href="https://linuxshark.github.io/dojo/arquitectura/#/dojo-dev-kit/0">Interactive diagram</a> ·
  <a href="docs/adoptar.md">Adopt it</a>
</p>

> **Status:** the kit ships **one plugin, `dojo-dev-kit`**, with the agent team, the skill that drives a work package
> from start to finish, a panel next to the chat and a hook that stops agents from committing or deploying. The gate
> engine, domain selection, the example and CI **don't exist yet** ([Roadmap](#roadmap)): your project brings its own
> gate.
>
> **Language note:** the plugin's agents, skills, panel and the rest of the docs are written in Spanish. Claude
> understands requests in English just fine; the trigger phrases shown below are the Spanish ones the skills look for.

## What it solves

When an agent team implements a work package, you need three things that every project ends up copying by hand (and
the copies drift apart):

- **A team that doesn't assume your stack.** Backend, frontend, QA, security and deployment agents that read your stack
  and commands from your project's `CLAUDE.md` instead of having them hard-coded.
- **A fixed sequence.** Plan → tasks with TDD and QA review → thermos → gate → report, with a checkpoint for
  irreversible changes and the rule that only the repo owner commits.
- **Knowing whether you're needed without reading the chat.** An agent is waiting for a permission, asking you a
  question, there's an irreversible change to approve, or it's time to commit.

The panel answers the last one and alerts you with a toast, a sound and, optionally, a push notification (its UI is
in Spanish):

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

On the left, the braille map: each folder in its own frame and each file in a small box with the texture of its code; they light up
when edited. It shows in a terminal with 84 columns or more; narrower, or on desktop, the panel keeps only the text
column (details in [`dojo-dev-kit/README.md`](dojo-dev-kit/README.md#panel-del-paquete)).

## What the plugin includes

| Piece | What it does | How to use it |
|---|---|---|
| Agents `backend`, `frontend`, `qa`, `security`, `deployment` | Implement, review and prepare deployment. `qa` is the single source of the review flow | Agent type `dojo-dev-kit:<role>` |
| Skill `implementa-paquete` | Brings in only the roles the plan asks for and drives it to the closing report | «activa el team e implementa <plan>» or `/dojo-dev-kit:implementa-paquete <plan>` |
| Skill `adoptar` | Detects your repo's stack, recommends only what fits and sets the kit up with your confirmation | «adopta el kit» or `/dojo-dev-kit:adoptar` |
| Work-package panel | Phase, progress per domain, agents and alerts next to the chat. Off by default | «… con el mod» at the end of the prompt, or `/panel on` |
| Protection hook | Blocks `git commit`, `git push`, `git tag` and deployments run from Claude Code | Automatic in projects with `.claude/dojo/` |
| `extras/thermos/` | The two reviewers thermos asks for, to copy into your project | See [`docs/adoptar.md`](docs/adoptar.md#5-thermos-y-sus-revisores-opcional) |

## Architecture

[![dojo-dev-kit architecture, step by step](docs/arquitectura/arquitectura.gif)](https://linuxshark.github.io/dojo/arquitectura/#/dojo-dev-kit/0)

In six steps: the owner approves a plan; the lead (main session) drives it with the `implementa-paquete` skill; the
team works through the `T<N>` tasks; the `proteger.mjs` hook stops `git commit`/`git push`; review and the gate record
their state with `estado.mjs`; the panel says «te toca commitear» (your turn to commit) and the owner commits.

- The mod (`dojo-dev-kit/`) watches the Claude Code session through hooks: agents, permissions, questions, tools and
  tasks. `register.tsx` is the only module with side effects. The logic (observed model, plan parsing, phase and
  alerts) lives in pure, tested modules.
- What the mod can't observe live (gate verdict, review result, irreversible changes) it reads from
  `.claude/estado-paquete.json`. That file is written **only** by `estado.mjs`, which your project's gate calls,
  whatever its stack.
- A missing verdict is drawn as `sin veredicto` (no verdict), never green. «Te toca commitear» requires a green gate,
  no open review issues, and a tree fingerprint matching both verdicts.

The interactive version (steps, pause, SVG/PNG export) lives in
[`docs/arquitectura/index.html`](docs/arquitectura/index.html) and is published at
<https://linuxshark.github.io/dojo/arquitectura/>, inside the kit portal (the LinuxShark site serves a copy of the
build; after regenerating the diagram, copy `docs/arquitectura/` again to that repo's `dojo/arquitectura/`). Locally
it has to be served, because modules don't load over `file://`: `cd docs/arquitectura && python3 -m http.server`
and open `http://127.0.0.1:8000/`. Add `?tema=claro` to the URL for the light theme.

### Regenerating the diagram

The source is [`docs/arquitectura/dojo-dev-kit.json`](docs/arquitectura/dojo-dev-kit.json), a lesson for
[arch-explainer](https://github.com/linuxshark/arch-explainer) (animated, step-by-step isometric diagrams). From an
arch-explainer clone, with `KIT` pointing to this repo:

```bash
npm install
rm -rf "$KIT/docs/arquitectura/index.html" "$KIT/docs/arquitectura/assets"
LECCION="$KIT/docs/arquitectura/dojo-dev-kit.json" TEMA=oscuro npm run build -- --outDir "$KIT/docs/arquitectura"
```

To re-record the GIF (needs ffmpeg and Playwright with Chromium, see arch-explainer's README):

```bash
(cd "$KIT/docs/arquitectura" && python3 -m http.server 8000) &
node scripts/grabar-gif.mjs http://127.0.0.1:8000/ dojo-dev-kit "$KIT/docs/arquitectura/arquitectura.gif" 1000 80 30
```

## Requirements

Required:

- Claude Code 2.1.332 or later.
- `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` and in-process teammates (teammates running in their own tmux panes don't
  show up in the panel).
- Node 22 or later for the hook and `estado.mjs` (no npm dependencies).
- git.

Optional, third-party (the kit doesn't redistribute them; you install them):

- **thermos**, for the closing review of each work package. Without it, the skill says so in the report and carries
  on.
- **The machine**, depending on your stack: anti-slop (oxlint) for JS/TS, ruff for Python, golangci-lint for Go, with
  the kit's ratchet against a baseline. Other stacks get no ratcheted machine; `qa` uses the lint from `## Comandos`
  or reports it as «no configurado» (not configured).

Where each one comes from: see [Credits](#credits).

## Installation

```
/plugin marketplace add linuxshark/agentic-dojo-kit
/plugin install dojo-dev-kit@agentic-dojo-kit
```

From the terminal: `claude plugin marketplace add linuxshark/agentic-dojo-kit` and
`claude plugin install dojo-dev-kit@agentic-dojo-kit`. To develop the kit from a clone:
`claude --plugin-dir <path>/agentic-dojo-kit/dojo-dev-kit`.

Once installed, the panel is **off** and the hook does nothing until the project has `.claude/dojo/`: your sessions
work exactly as before.

## Adopting it in your repo

With the plugin installed, open a session in your repo and type:

```
/dojo-dev-kit:adoptar
```

The skill detects your stack (languages, frameworks, package managers, linters, commands and CI), shows you a summary,
recommends only what fits along with each tool's original source, and asks you in a single round what you accept.
With your confirmation it creates `.claude/dojo/`, copies the kit's scripts with their version, installs thermos from
its source, configures «the machine» ratchet and proposes the `CLAUDE.md` sections you're missing (it never touches
the ones you already have): first it interviews you about deployment, sensitive files, irreversible actions and
documents, with a proposal drawn from your repo and an «I don't know, you choose» option. It doesn't commit: the final report tells you what to commit. Running it again only
offers what's pending: what changed and what you declined before (it's offered again; no «no» is remembered).

What stays in your project (the plugin itself is never edited):

- `.claude/dojo/`: marks the project as adopted (activates the hooks). Optionally `proteger.json` to extend or trim the
  list of blocked commands, `permisos.json` to turn off agent permissions through the lead (see the plugin README),
  `<role>.md` with notes for a single role, and `trinquete.json` + `trinquete-baseline.json`
  if you configured the machine.
- Six sections in your `CLAUDE.md`: `## Stack`, `## Comandos`, `## Despliegue`, `## Archivos sensibles`,
  `## Irreversibles` and `## Documentos del paquete`. If one is missing, the agent says so and doesn't make things up.
- `scripts/estado.mjs` (if you want the panel) and `scripts/trinquete.mjs` (if you configured the machine), copied
  from the plugin with a version marker.
- Your gate, which reports to the panel through `estado.mjs` at each layer.
- thermos and its two reviewers in `.claude/agents/`, if you use them.

What the skill does step by step, the manual procedure without it, the sections template and how to migrate an
existing `.claude/agents/`: [`docs/adoptar.md`](docs/adoptar.md) (in Spanish).

## The plan the team reads

```markdown
# Carrito · Plan

Dominios: pedidos, pagos · Equipo: backend, qa · Irreversibles: ninguno

## Task 1 — Calcular el total [backend]

## Task 2 — Mensajes de confirmación [backend]

Dominios: correo
```

- The header declares `Dominios` (domains), `Equipo` (the roles that join), `Irreversibles` and, if needed, `Rama`
  (branch). A task touching other domains declares them on its own line.
- The team titles its tasks `T<N> — …`, matching the plan's «## Task N». Anything else counts as «sin dominio» (no
  domain).
- If the lead didn't register the tasks, the panel infers progress from `<role>-t<N>` agents, but never marks a task
  as done: once QA finishes it shows `T<N> ?` (verdict unknown).
- When QA rejects a task, it reopens it with `TaskUpdate status: in_progress`. If a task is reopened twice, the panel
  alerts you.

To start:

```
activa el team e implementa docs/carrito/plan.md con el mod
```

«con el mod» turns the panel on (so does `/panel on`; it turns off with `/panel off` or when the session ends).

## Lifecycle of a work package

The sequence lives only in the `implementa-paquete` skill; the review flow, only in the `qa` agent.

1. **Plan:** the owner approves a plan with tasks, domains and team.
2. **Tasks:** the lead brings in only the plan's roles; each task follows TDD and QA reviews it. An irreversible
   change goes on its own, is rehearsed in a disposable environment and waits for the owner's explicit approval.
3. **Review:** the machine (if configured) and thermos review the change; the lead records the result with
   `estado.mjs`.
4. **Gate:** your project's gate runs once and writes its verdict.
5. **Report:** with a current green gate and thermos with no open issues, the panel says «te toca commitear». The
   owner reviews and commits from their own terminal.

## Panel options

In the plugin settings (`dojo-dev-kit`):

| Option | Default | What it does |
|---|---|---|
| `push` | `false` | Besides the toast and sound, sends a push notification (Claude app) for important alerts |
| `umbralInactividadMin` | `10` | Minutes of agent inactivity before alerting |

## Development

```bash
claude plugin test dojo-dev-kit                    # panel tests
claude plugin validate dojo-dev-kit
node --test dojo-dev-kit/scripts/*.test.mjs dojo-dev-kit/hooks/proteger.test.mjs dojo-dev-kit/hooks/permisos.test.mjs
node dojo-dev-kit/scripts/generar-aviso.mjs        # regenerates dojo-dev-kit/assets/aviso.wav
```

## Roadmap

Piece 2, in design:

- A Node gate engine (`scripts/gate.mjs`) reading its layers from JSON.
- Domain selection (`dominios.mjs`): what to run based on the plan's and the diff's domains. A file with no domain
  runs everything.
- Spec, plan and ledger templates, a minimal pure-Node example and the CI workflow.

## Credits

The kit builds on third-party work. It redistributes none of it: each piece is installed from its original source,
under its own license.

| What | What the kit uses it for | Source |
|---|---|---|
| thermos (`thermos`, `thermo-nuclear-review`, `thermo-nuclear-code-quality-review`) | The judge: closing review of each work package. The two reviewers in `dojo-dev-kit/extras/thermos/` are the kit's own definitions that invoke it | [cursor/plugins](https://github.com/cursor/plugins) |
| anti-slop (`install-anti-slop`) | The machine in JS/TS projects: oxlint rules as a ratchet | [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop) |
| oxlint | The linter behind anti-slop; the ratchet runs it through its adapter | [oxc-project/oxc](https://github.com/oxc-project/oxc) |
| ruff | The recommended machine for Python projects, with the kit's ratchet | [astral-sh/ruff](https://github.com/astral-sh/ruff) |
| golangci-lint | The recommended machine for Go projects, with the kit's ratchet | [golangci/golangci-lint](https://github.com/golangci/golangci-lint) |
| The two-referee model (machine and judge) | Basis of the `qa` review flow | [Árbitros del Código](https://www.tododeia.com/community/arbitros-del-codigo) |
| Four-step protocol before merging AI code (real case, minimal diff, assumptions, regression) | The «Código casi correcto» (almost-correct code) checks in `qa` and the report lines of each implementer | [Instagram reel](https://www.instagram.com/reel/DgVvTt4xC66/) |
| superpowers | The way of working with plans, TDD, subagents and rulings the kit was built with | [obra/superpowers](https://github.com/obra/superpowers) |
| Claude Security plugin's live view (Anthropic) | Idea behind the panel's braille map: phase rail, file treemap with code texture and flashes. Own code, nothing copied | plugin `claude-security`, marketplace `claude-plugins-official` |
| Squarified treemap (Bruls, Huizing and van Wijk, 2000) | Layout algorithm of the map (`treemap.ts`) | [Squarified Treemaps](https://doi.org/10.1007/978-3-7091-6783-0_4) |
| arch-explainer | Animated isometric architecture diagram | [linuxshark/arch-explainer](https://github.com/linuxshark/arch-explainer) |

## License

[MIT](LICENSE)
