#!/usr/bin/env node
// Hook PreToolUse (Bash): un agente del team corre sin preguntar solo lo que el proyecto declara en `## Comandos`
// (más una base de solo lectura); lo demás se lo pide al lead, que lo corre en la sesión principal, donde la persona
// aprueba o rechaza. En la sesión principal no decide nada. Un fallo interno no decide: manda el flujo normal.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { raizProyecto, segmentos } from './proteger.mjs';

// «…» al final: acepta argumentos. Sin «…», un comando declarado solo vale tal cual.
export const BASE_LECTURA = [
  'git status …', 'git diff …', 'git log …', 'git show …', 'ls …', 'pwd', 'head …', 'tail …', 'wc …', 'grep …',
];

// Lo que puede escribir o ejecutar algo escondido nunca se autoaprueba: redirección, expansiones y sustituciones
// de bash y zsh (`$…`, `(…)`, `{…}`, globs con calificadores, `=(…)`) y la barra invertida con salto de línea.
const PELIGROSO = /[()$`{}<>]|\\\n/;
const ABIERTO = /\s+(…|\.\.\.)$/;
// Una variable delante cambia qué corre de verdad (GIT_EXTERNAL_DIFF, LD_PRELOAD, NODE_OPTIONS, PAGER…).
const ASIGNACION = /^[A-Za-z_][A-Za-z0-9_]*=/;
// Opciones de git que escriben archivos, ejecutan programas o leen fuera del repo.
const GIT_RIESGO = /^--(output|ext-diff|textconv|exec|no-index|upload-pack|receive-pack|config-env)/;

/** Un segmento que nunca se autoaprueba, aunque empiece por un comando permitido. */
function riesgoso(palabras) {
  if (ASIGNACION.test(palabras[0] ?? '')) return true;
  if (palabras[0] !== 'git') return false;
  // Opciones globales (`-c`, `-C`, `--exec-path`…) antes del subcomando: config o directorio a elección del agente.
  if ((palabras[1] ?? '').startsWith('-')) return true;
  return palabras.some((p) => GIT_RIESGO.test(p));
}

/** Líneas del primer bloque ```bash bajo `## Comandos`, sin comentarios ni vacías. */
export function comandosDeclarados(claudeMd) {
  const lineas = claudeMd.split('\n');
  const inicio = lineas.findIndex((l) => /^##\s+Comandos\s*$/.test(l));
  if (inicio < 0) return [];
  const salida = [];
  let dentro = false;
  let otroBloque = false;
  for (const l of lineas.slice(inicio + 1)) {
    if (!dentro && !otroBloque && /^##\s/.test(l)) break;
    if (/^```/.test(l)) {
      if (dentro) break;
      // Solo abre un bloque cuyo lenguaje es exactamente bash, sh o shell; el cierre de otro bloque no abre nada.
      if (otroBloque) otroBloque = false;
      else if (/^```(bash|sh|shell)\s*$/.test(l)) dentro = true;
      else otroBloque = true;
      continue;
    }
    if (!dentro) continue;
    const limpio = l.replace(/(^|\s)#.*$/, '').trim();
    if (limpio) salida.push(limpio);
  }
  return salida;
}

/** El segmento es el permitido tal cual, o lo extiende si el permitido termina en «…». */
function coincide(palabras, permitido) {
  const abierto = ABIERTO.test(permitido);
  const e = permitido.replace(ABIERTO, '').split(/\s+/).filter(Boolean);
  if (!e.length || (abierto ? palabras.length < e.length : palabras.length !== e.length)) return false;
  return e.every((w, i) => palabras[i] === w);
}

/** `gitRiesgoso`: la config de git ejecuta programas (diff.external, fsmonitor, textconv): ningún git va solo. */
export function decidir(comando, permitidos, { gitRiesgoso = false } = {}) {
  const limpio = typeof comando === 'string' ? comando.replace(/\s*2>&1/g, '') : '';
  const segs = segmentos(limpio);
  const ok =
    segs.length > 0 &&
    !PELIGROSO.test(limpio) &&
    segs.every(
      (s) => !riesgoso(s) && !(gitRiesgoso && s[0] === 'git') && permitidos.some((p) => coincide(s, p)),
    );
  if (ok) return { decision: 'allow' };
  return {
    decision: 'deny',
    razon:
      `dojo-dev-kit: «${comando}» no está en \`## Comandos\` del CLAUDE.md. No lo corras ni lo rodees: ` +
      'pídeselo al lead con el comando exacto y para qué lo necesitas; si no puedes escribirle, termina y déjalo ' +
      'pendiente en tu informe.',
  };
}

/** `.claude/dojo/permisos.json`: ausente → activo; inválido → activo con aviso. */
function desactivado(raiz) {
  const ruta = join(raiz, '.claude', 'dojo', 'permisos.json');
  if (!existsSync(ruta)) return false;
  try {
    const c = JSON.parse(readFileSync(ruta, 'utf8'));
    const ok = c && typeof c === 'object' && !Array.isArray(c) && (c.desactivado === undefined || typeof c.desactivado === 'boolean');
    if (ok) return c.desactivado === true;
  } catch {}
  console.error('dojo-dev-kit: aviso: permisos.json inválido (esperado {desactivado?: boolean}); sigue activo');
  return false;
}

/** El CLAUDE.md de HEAD: lo que un agente agregue sin commitear no le da permisos. */
function claudeMdCommiteado(raiz) {
  const r = spawnSync('git', ['show', 'HEAD:CLAUDE.md'], { cwd: raiz, encoding: 'utf8' });
  return r.status === 0 ? r.stdout : '';
}

/** ¿La config de git (cualquier nivel) hace que leer el repo ejecute un programa? */
function configGitRiesgosa(raiz) {
  const r = spawnSync(
    'git',
    ['config', '--get-regexp', '^(diff\\.external|core\\.fsmonitor|diff\\..*\\.(textconv|command))$'],
    { cwd: raiz, encoding: 'utf8' },
  );
  return r.status === 0 && r.stdout.trim() !== '';
}

function main() {
  try {
    const entrada = JSON.parse(readFileSync(0, 'utf8'));
    if (!entrada.agent_id) return 0;
    const raiz = raizProyecto(entrada.cwd || process.cwd());
    if (!existsSync(join(raiz, '.claude', 'dojo')) || desactivado(raiz)) return 0;
    const declarados = comandosDeclarados(claudeMdCommiteado(raiz));
    const d = decidir(entrada.tool_input?.command, [...declarados, ...BASE_LECTURA], {
      gitRiesgoso: configGitRiesgosa(raiz),
    });
    const salida = { hookEventName: 'PreToolUse', permissionDecision: d.decision };
    if (d.decision === 'deny') salida.permissionDecisionReason = d.razon;
    process.stdout.write(JSON.stringify({ hookSpecificOutput: salida }));
    return 0;
  } catch (e) {
    console.error(`dojo-dev-kit: aviso: permisos.mjs falló (${e.message}); decide el flujo normal`);
    return 0;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exit(main());
