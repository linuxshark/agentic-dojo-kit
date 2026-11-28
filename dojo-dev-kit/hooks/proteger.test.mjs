import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LISTA_POR_DEFECTO, listaEfectiva, bloqueado, raizProyecto, leerConfig } from './proteger.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'proteger.mjs');

test('bloquea comandos protegidos', () => {
  const casos = [
    ['git commit -m x', 'git commit'],
    ['FOO=1 git commit', 'git commit'],
    ['cd a && git push origin x', 'git push'],
    ['echo a; git tag v1', 'git tag'],
    ['git -C ruta commit -m x', 'git commit'],
    ['git -c user.name=a commit -m x', 'git commit'],
    ['terraform apply -auto-approve', 'terraform apply'],
    ['ls | npm publish', 'npm publish'],
  ];
  for (const [c, esperado] of casos) assert.equal(bloqueado(c, LISTA_POR_DEFECTO), esperado, c);
});

test('deja pasar comandos inocuos', () => {
  for (const c of ['git status', 'git log --grep commit', 'echo "git commit"', "echo 'a; git push'", 'git commit-tree abc', '']) {
    assert.equal(bloqueado(c, LISTA_POR_DEFECTO), null, c);
  }
});

test('listaEfectiva', () => {
  const l = listaEfectiva({ agregar: ['make deploy'], quitar: ['git tag'] });
  assert.ok(l.includes('make deploy'));
  assert.ok(!l.includes('git tag'));
  assert.equal(listaEfectiva({ desactivado: true }), null);
  assert.deepEqual(listaEfectiva(null), LISTA_POR_DEFECTO);
  assert.equal(bloqueado('make deploy', l), 'make deploy');
});

function tmpRepo() {
  const d = realpathSync(mkdtempSync(join(tmpdir(), 'proteger-')));
  spawnSync('git', ['init', '-q'], { cwd: d });
  return d;
}

test('Foco 3: leerConfig con JSON roto o forma inválida', () => {
  for (const txt of ['{oops', '{ "agregar": 3 }']) {
    const d = tmpRepo();
    mkdirSync(join(d, '.claude/dojo'), { recursive: true });
    writeFileSync(join(d, '.claude/dojo/proteger.json'), txt);
    const r = leerConfig(d);
    assert.equal(r.config, null);
    assert.ok(r.aviso && r.aviso.length > 0);
  }
  const d = tmpRepo();
  assert.deepEqual(leerConfig(d), { config: null });
});

function cli(cwd, command) {
  return spawnSync('node', [SCRIPT], { input: JSON.stringify({ cwd, tool_input: { command } }), encoding: 'utf8' });
}

test('Foco 4: CLI sin .claude/dojo/ deja pasar; con él y cwd en subcarpeta bloquea', () => {
  const d = tmpRepo();
  mkdirSync(join(d, 'sub/carpeta'), { recursive: true });
  assert.equal(cli(d, 'git commit -m x').status, 0);
  mkdirSync(join(d, '.claude/dojo'), { recursive: true });
  const r = cli(join(d, 'sub/carpeta'), 'git commit -m x');
  assert.equal(r.status, 2);
  assert.equal(r.stderr.trim(), 'dojo-dev-kit: «git commit» está bloqueado para agentes en este proyecto. Lo corre la persona dueña.');
  assert.equal(cli(d, 'git status').status, 0);
  assert.equal(raizProyecto(join(d, 'sub/carpeta')), d);
});

test('CLI: entrada inválida no rompe el tool; config desactivado deja pasar', () => {
  const r = spawnSync('node', [SCRIPT], { input: 'no es json', encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stderr, /dojo-dev-kit/);
  const d = tmpRepo();
  mkdirSync(join(d, '.claude/dojo'), { recursive: true });
  writeFileSync(join(d, '.claude/dojo/proteger.json'), '{"desactivado": true}');
  assert.equal(cli(d, 'git commit -m x').status, 0);
});

test('CLI invocado por un symlink también bloquea', () => {
  const d = tmpRepo();
  mkdirSync(join(d, '.claude/dojo'), { recursive: true });
  const enlace = join(mkdtempSync(join(tmpdir(), 'enlace-')), 'proteger.mjs');
  symlinkSync(SCRIPT, enlace);
  const r = spawnSync('node', [enlace], { input: JSON.stringify({ cwd: d, tool_input: { command: 'git commit -m x' } }), encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /«git commit»/);
});

test('agregar con git de varias palabras y vercel --prod en cualquier posición', () => {
  const lista = listaEfectiva({ agregar: ['git stash drop'] });
  assert.equal(bloqueado('git stash drop', lista), 'git stash drop');
  assert.equal(bloqueado('git -C x stash drop stash@{0}', lista), 'git stash drop');
  assert.equal(bloqueado('git stash list', lista), null);
  assert.equal(bloqueado('vercel deploy --prod', LISTA_POR_DEFECTO), 'vercel --prod');
  assert.equal(bloqueado('vercel --prod', LISTA_POR_DEFECTO), 'vercel --prod');
  assert.equal(bloqueado('vercel deploy', LISTA_POR_DEFECTO), null);
});
