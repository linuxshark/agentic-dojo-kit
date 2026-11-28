import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FUENTE_POR_DEFECTO, RUTAS_THERMOS, instalar, parsearArgs } from './instalar-thermos.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), 'instalar-thermos.mjs');
const REVISORES = ['thermo-nuclear-code-quality-review-subagent.md', 'thermo-nuclear-review-subagent.md'];

function git(cwd, ...args) {
  const r = spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

// Repo git local falso con las rutas indicadas (cada una con un SKILL.md).
function fuenteFalsa(rutas = RUTAS_THERMOS) {
  const dir = mkdtempSync(join(tmpdir(), 'fuente-'));
  for (const r of rutas) {
    mkdirSync(join(dir, r), { recursive: true });
    writeFileSync(join(dir, r, 'SKILL.md'), `skill ${r}\n`);
  }
  mkdirSync(join(dir, 'otra'), { recursive: true });
  writeFileSync(join(dir, 'otra', 'x.txt'), 'x\n');
  git(dir, 'init', '-q');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}

const proyecto = () => mkdtempSync(join(tmpdir(), 'proy-'));

test('copia las tres skills y los dos revisores, y el .gitignore una sola vez', () => {
  const fuente = fuenteFalsa();
  const raiz = proyecto();
  for (let i = 0; i < 2; i++) {
    const r = spawnSync('node', [CLI, raiz, '--fuente', fuente], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, new RegExp(fuente.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  for (const n of ['thermos', 'thermo-nuclear-review', 'thermo-nuclear-code-quality-review']) {
    assert.ok(existsSync(join(raiz, '.claude', 'skills', n, 'SKILL.md')), n);
  }
  for (const f of REVISORES) assert.ok(existsSync(join(raiz, '.claude', 'agents', f)), f);
  const gi = readFileSync(join(raiz, '.gitignore'), 'utf8').split('\n');
  assert.equal(gi.filter((l) => l === '.claude/skills/thermo*').length, 1);
});

test('fuente sin una ruta: sale 1 y no copia nada', () => {
  const fuente = fuenteFalsa(RUTAS_THERMOS.filter((r) => !r.startsWith('cursor-team-kit')));
  const raiz = proyecto();
  const r = spawnSync('node', [CLI, raiz, '--fuente', fuente], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /cursor-team-kit/);
  assert.deepEqual(readdirSync(raiz), []);
});

test('revisor existente distinto no se toca y hay aviso', () => {
  const fuente = fuenteFalsa();
  const raiz = proyecto();
  mkdirSync(join(raiz, '.claude', 'agents'), { recursive: true });
  const propio = join(raiz, '.claude', 'agents', REVISORES[0]);
  writeFileSync(propio, 'mío\n');
  const { copiadas, avisos } = instalar(raiz, fuente);
  assert.equal(readFileSync(propio, 'utf8'), 'mío\n');
  assert.equal(avisos.length, 1);
  assert.match(avisos[0], new RegExp(REVISORES[0]));
  assert.ok(!copiadas.some((c) => c.endsWith(REVISORES[0])));
  assert.ok(existsSync(join(raiz, '.claude', 'agents', REVISORES[1])));
});

test('parsearArgs: sin --fuente usa la fuente por defecto y conserva la raíz', () => {
  assert.deepEqual(parsearArgs(['/tmp/proy']), { raiz: '/tmp/proy', fuente: FUENTE_POR_DEFECTO });
  assert.deepEqual(parsearArgs(['/tmp/proy', '--fuente', '/f']), { raiz: '/tmp/proy', fuente: '/f' });
  assert.deepEqual(parsearArgs(['--fuente', '/f', '/tmp/proy']), { raiz: '/tmp/proy', fuente: '/f' });
});

test('parsearArgs: flags desconocidos, --fuente=url, sin raíz o sin valor → error', () => {
  for (const args of [['/p', '--fuente=/f'], ['/p', '--otro'], [], ['/p', '--fuente'], ['/p', '/q']]) {
    assert.ok(parsearArgs(args).error, JSON.stringify(args));
  }
});

test('CLI sin --fuente instala desde la fuente por defecto (reescrita a un repo local, sin red)', () => {
  const fuente = fuenteFalsa();
  const raiz = proyecto();
  const env = {
    ...process.env,
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: `url.${fuente}.insteadOf`,
    GIT_CONFIG_VALUE_0: FUENTE_POR_DEFECTO,
  };
  const r = spawnSync('node', [CLI, raiz], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  // El contenido de la fuente falsa prueba que no se clonó la fuente real.
  assert.equal(readFileSync(join(raiz, '.claude', 'skills', 'thermos', 'SKILL.md'), 'utf8'), 'skill thermos/skills/thermos\n');
});

test('CLI: flag desconocido o --fuente=url sale 2 con uso', () => {
  for (const extra of ['--fuente=/x', '--seco']) {
    const r = spawnSync('node', [CLI, proyecto(), extra], { encoding: 'utf8' });
    assert.equal(r.status, 2, extra);
    assert.match(r.stderr, /uso:/);
  }
});
