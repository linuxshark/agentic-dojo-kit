# Revisores de thermos

Dos subagentes (`thermo-nuclear-review-subagent` y `thermo-nuclear-code-quality-review-subagent`) que la skill
`thermos` pide por nombre simple. Son solo lectura: cargan su skill, verifican con archivo:línea y responden
Crítico / Importante / Menor.

`thermos` es software de terceros ([cursor/plugins](https://github.com/cursor/plugins)) y este kit no lo redistribuye: instálalo tú. Un agente de plugin solo se resuelve
con prefijo (`dojo-dev-kit:…`), por eso estos dos no viven en `agents/`: cópialos al proyecto que adopta el kit.

```bash
cp <plugin>/extras/thermos/*.md .claude/agents/
```
