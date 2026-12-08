import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_LECTURA, comandosDeclarados, decidir } from './permisos.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'permisos.mjs');

const CLAUDE_MD = [
  '# Proyecto',
  '',
  '## Comandos',
  '',
  '```bash',
  'npm test …            # tests',
  'npm run lint',
  '',
  '# comentario suelto',
  '```',
  '',
  '## Despliegue',
  '',
  '```bash',
  'gcloud run deploy',
  '```',
].join('\n');

test('comandosDeclarados: el bloque bash de ## Comandos, sin comentarios ni vacías', () => {
  assert.deepEqual(comandosDeclarados(CLAUDE_MD), ['npm test …', 'npm run lint']);
});

test('comandosDeclarados: sin sección o sin bloque → []', () => {
  assert.deepEqual(comandosDeclarados('# Nada\n\n## Stack\n\nnode'), []);
  assert.deepEqual(comandosDeclarados('## Comandos\n\nnpm test\n'), []);
});

const PERMITIDOS = ['npm test …', 'npm run lint', ...BASE_LECTURA];

test('decidir: permite lo declarado y la base de lectura en todos los segmentos', () => {
  for (const c of ['npm test', 'npm test -- x', 'npm test 2>&1 | tail -5', 'git status && git diff', 'git log --oneline -5']) {
    assert.deepEqual(decidir(c, PERMITIDOS), { decision: 'allow' }, c);
  }
});

test('decidir: niega lo no declarado, redirecciones y sustituciones', () => {
  for (const c of ['rm -rf x', 'npm test > out.txt', 'npm test $(rm x)', 'npm test `rm x`', 'npm test; rm x', 'diff <(ls) x', '']) {
    const d = decidir(c, PERMITIDOS);
    assert.equal(d.decision, 'deny', c);
    assert.match(d.razon, /pídeselo al lead/);
  }
});

test('comandosDeclarados: solo bloques que abren como bash/sh/shell; el cierre de otro bloque no abre', () => {
  const md = '## Comandos\n\n```text\nsalida\n```\nmake clean borra build\n```bash title=x\nrm -rf /\n```\n```sh\nnpm test\n```\n'
  assert.deepEqual(comandosDeclarados(md), ['npm test']);
});

test('decidir: un declarado sin «…» solo vale exacto; con «…» acepta argumentos', () => {
  const p = ['claude --plugin-dir ./kit', 'npm test …'];
  assert.equal(decidir('claude --plugin-dir ./kit', p).decision, 'allow');
  assert.equal(decidir('claude --plugin-dir ./kit -p x --dangerously-skip-permissions', p).decision, 'deny');
  assert.equal(decidir('npm test -- src/a.test.ts', p).decision, 'allow');
});

test('decidir: niega expansiones de zsh/bash y la barra invertida con salto de línea', () => {
  for (const c of ['ls $\\\n(touch /tmp/pwn)', "ls *(e:'touch x':)", 'ls =(touch x)', 'wc ${(e)x}', 'ls $HOME', 'ls {a,b}']) {
    assert.equal(decidir(c, PERMITIDOS).decision, 'deny', JSON.stringify(c));
  }
});

test('decidir: con config de git riesgosa, ningún git se autoaprueba', () => {
  assert.equal(decidir('git status', PERMITIDOS, { gitRiesgoso: true }).decision, 'deny');
  assert.equal(decidir('ls', PERMITIDOS, { gitRiesgoso: true }).decision, 'allow');
});

test('decidir: niega variables delante del comando (GIT_*, LD_*, NODE_OPTIONS…)', () => {
  for (const c of ['FOO=1 npm test', 'GIT_EXTERNAL_DIFF=./x git diff', 'NODE_OPTIONS=--require=./x npm test', 'git status && PAGER=x git log']) {
    assert.equal(decidir(c, PERMITIDOS).decision, 'deny', c);
  }
});

test('decidir: niega opciones de git que escriben o ejecutan, y opciones globales de git', () => {
  for (const c of [
    'git diff --output=/tmp/x', 'git log --output /tmp/x', 'git diff --ext-diff', 'git show --textconv HEAD',
    'git diff --no-index /etc/passwd x', 'git -c core.pager=./x log', 'git -C /otro status', 'git --exec-path=./x status',
  ]) {
    assert.equal(decidir(c, PERMITIDOS).decision, 'deny', c);
  }
});

function proyecto({ dojo = true, claudeMd = CLAUDE_MD, config } = {}) {
  const d = mkdtempSync(join(tmpdir(), 'permisos-'));
  spawnSync('git', ['init', '-q'], { cwd: d });
  if (dojo) mkdirSync(join(d, '.claude', 'dojo'), { recursive: true });
  if (claudeMd !== null) {
    writeFileSync(join(d, 'CLAUDE.md'), claudeMd);
    spawnSync('git', ['add', 'CLAUDE.md'], { cwd: d });
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x'], { cwd: d });
  }
  if (config !== undefined) writeFileSync(join(d, '.claude', 'dojo', 'permisos.json'), config);
  return d;
}

function correr(cwd, command, agente = 'a1') {
  const entrada = { cwd, tool_name: 'Bash', tool_input: { command }, ...(agente ? { agent_id: agente } : {}) };
  return spawnSync('node', [SCRIPT], { input: JSON.stringify(entrada), encoding: 'utf8' });
}

const decision = (r) => JSON.parse(r.stdout).hookSpecificOutput;

test('proceso: agente con comando declarado → allow', () => {
  const r = correr(proyecto(), 'npm test');
  assert.equal(r.status, 0);
  assert.equal(decision(r).hookEventName, 'PreToolUse');
  assert.equal(decision(r).permissionDecision, 'allow');
});

test('proceso: agente con comando no declarado → deny con la razón', () => {
  const r = correr(proyecto(), 'rm -rf build');
  assert.equal(r.status, 0);
  assert.equal(decision(r).permissionDecision, 'deny');
  assert.match(decision(r).permissionDecisionReason, /rm -rf build/);
});

test('proceso: sin CLAUDE.md solo vale la base de lectura', () => {
  const d = proyecto({ claudeMd: null });
  assert.equal(decision(correr(d, 'git status')).permissionDecision, 'allow');
  assert.equal(decision(correr(d, 'npm test')).permissionDecision, 'deny');
});

test('proceso: lo agregado a CLAUDE.md sin commitear no da permisos', () => {
  const d = proyecto();
  writeFileSync(join(d, 'CLAUDE.md'), CLAUDE_MD.replace('npm run lint', 'npm run lint\ncurl …'));
  assert.equal(decision(correr(d, 'curl http://x')).permissionDecision, 'deny');
  assert.equal(decision(correr(d, 'npm test')).permissionDecision, 'allow');
});

test('proceso: diff.external en .git/config → git status ya no se autoaprueba', () => {
  const d = proyecto();
  spawnSync('git', ['config', 'diff.external', '/tmp/x.sh'], { cwd: d });
  assert.equal(decision(correr(d, 'git status')).permissionDecision, 'deny');
});

test('proceso: sin decisión en la sesión principal, sin .claude/dojo o desactivado', () => {
  assert.equal(correr(proyecto(), 'rm -rf x', null).stdout, '');
  assert.equal(correr(proyecto({ dojo: false }), 'rm -rf x').stdout, '');
  assert.equal(correr(proyecto({ config: '{"desactivado": true}' }), 'rm -rf x').stdout, '');
});

test('proceso: permisos.json inválido avisa y sigue activo', () => {
  const r = correr(proyecto({ config: '{"desactivado": "si"}' }), 'rm -rf x');
  assert.match(r.stderr, /permisos\.json inválido/);
  assert.equal(decision(r).permissionDecision, 'deny');
});

test('proceso: entrada ilegible → exit 0 sin decisión', () => {
  const r = spawnSync('node', [SCRIPT], { input: 'no es json', encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});
