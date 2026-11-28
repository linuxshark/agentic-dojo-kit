import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADAPTADORES, comparar, huellas, resolverBinario } from './trinquete.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(AQUI, 'trinquete.mjs');
const fixture = (nombre) => readFileSync(join(AQUI, 'fixtures', 'linters', nombre), 'utf8');

function arbol(archivos, prefijo = 'trinquete-') {
  const raiz = mkdtempSync(join(tmpdir(), prefijo));
  for (const [ruta, texto] of Object.entries(archivos)) {
    mkdirSync(dirname(join(raiz, ruta)), { recursive: true });
    writeFileSync(join(raiz, ruta), texto);
  }
  return raiz;
}

function ejecutable(ruta, texto) {
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, texto);
  chmodSync(ruta, 0o755);
}

// --- adaptadores ---

test('oxlint: normaliza solo los errores (los warnings no cuentan)', () => {
  const d = ADAPTADORES.oxlint.normalizar(fixture('oxlint.json'));
  assert.equal(d.length, 3);
  assert.deepEqual(d[0], { regla: 'eslint(no-unused-vars)', archivo: 'src/lib/contador.ts', linea: 7 });
  assert.ok(!d.some((x) => x.regla === 'eslint(no-console)'));
});

test('ruff: normaliza todo, con regla de sintaxis cuando code es null', () => {
  const d = ADAPTADORES.ruff.normalizar(fixture('ruff.json'));
  assert.equal(d.length, 4);
  assert.deepEqual(d[1], { regla: 'E711', archivo: '/proyecto/backend/app/modelos.py', linea: 12 });
  assert.equal(d[2].regla, 'syntax-error');
  assert.deepEqual(d[3], { regla: 'invalid-syntax', archivo: '/proyecto/backend/app/roto2.py', linea: 4 });
});

test('golangci-lint v1 y v2: normaliza toda incidencia', () => {
  const v1 = ADAPTADORES['golangci-lint'].normalizar(fixture('golangci-v1.json'));
  assert.equal(v1.length, 2);
  assert.deepEqual(v1[0], { regla: 'errcheck', archivo: 'internal/almacen/archivo.go', linea: 23 });
  const v2 = ADAPTADORES['golangci-lint'].normalizar(fixture('golangci-v2.json'));
  assert.equal(v2.length, 3);
  assert.deepEqual(v2[2], { regla: 'unused', archivo: 'internal/saludo/suma.go', linea: 12 });
  assert.deepEqual(ADAPTADORES['golangci-lint'].normalizar('{"Issues":null,"Report":{}}'), []);
});

test('args por linter: JSON y golangci-lint según versión mayor', () => {
  assert.deepEqual(ADAPTADORES.oxlint.args(1), ['--format=json', '.']);
  assert.deepEqual(ADAPTADORES.ruff.args(0), ['check', '--output-format=json', '.']);
  assert.deepEqual(ADAPTADORES['golangci-lint'].args(1), ['run', '--out-format=json']);
  assert.deepEqual(ADAPTADORES['golangci-lint'].args(2), ['run', '--output.json.path=stdout', '--show-stats=false']);
});

test('foco 3: salida que no es JSON o no tiene la forma esperada lanza', () => {
  for (const linter of Object.keys(ADAPTADORES)) {
    const a = ADAPTADORES[linter];
    assert.throws(() => a.normalizar('pnpm: warning\n{"diagnostics":[]}'), undefined, linter);
    assert.throws(() => a.normalizar(''), undefined, linter);
    assert.throws(() => a.normalizar('\u001b[31merror\u001b[0m'), undefined, linter);
    assert.throws(() => a.normalizar('{"otra":"cosa"}'), undefined, linter);
  }
  assert.throws(() => ADAPTADORES.ruff.normalizar('{}'));
  assert.throws(() => ADAPTADORES.oxlint.normalizar('{"diagnostics":[],"number_of_files":0}'), /ningún archivo/);
});

// --- huellas y comparar ---

test('huellas: prefijo, regla y texto recortado; estables ante cambio de ruta o línea', () => {
  const lineas = { 'a.ts:3': '  let x = 1;  ', 'b/c.ts:40': 'let x = 1;' };
  const leer = (archivo, linea) => lineas[`${archivo}:${linea}`];
  const h1 = huellas([{ regla: 'r1', archivo: 'a.ts', linea: 3 }], leer, 'oxlint@.');
  const h2 = huellas([{ regla: 'r1', archivo: 'b/c.ts', linea: 40 }], leer, 'oxlint@.');
  assert.deepEqual(h1, ['oxlint@.|r1|let x = 1;']);
  assert.deepEqual(h1, h2);
  assert.deepEqual(huellas([{ regla: 'r', archivo: 'x', linea: null }], () => 'no', 'p'), ['p|r|']);
});

test('comparar: multiconjunto (las repetidas cuentan)', () => {
  assert.deepEqual(comparar(['a', 'a', 'b'], ['a', 'b']), { nuevas: ['a'], bajas: [] });
  assert.deepEqual(comparar(['a'], ['a', 'a', 'c']), { nuevas: [], bajas: ['a', 'c'] });
  assert.deepEqual(comparar(['b', 'a'], ['a', 'b']), { nuevas: [], bajas: [] });
});

// --- resolverBinario ---

test('resolverBinario: node_modules/.bin subiendo hasta la raíz, antes que el PATH', () => {
  const raiz = arbol({ 'paquetes/web/x.ts': '' }, 'trinquete bin-');
  const enPath = mkdtempSync(join(tmpdir(), 'trinquete-path-'));
  ejecutable(join(enPath, 'oxlint'), '#!/bin/sh\n');
  ejecutable(join(raiz, 'node_modules/.bin/oxlint'), '#!/bin/sh\n');
  assert.deepEqual(resolverBinario('oxlint', 'paquetes/web', raiz, enPath), {
    cmd: join(raiz, 'node_modules/.bin/oxlint'),
    args: [],
  });
  rmSync(join(raiz, 'node_modules'), { recursive: true });
  assert.deepEqual(resolverBinario('oxlint', 'paquetes/web', raiz, enPath), { cmd: join(enPath, 'oxlint'), args: [] });
  assert.equal(resolverBinario('oxlint', 'paquetes/web', raiz, ''), null);
});

test('resolverBinario: ruff en .venv/bin, luego uv run si hay uv.lock', () => {
  const raiz = arbol({ 'back end/uv.lock': '' }, 'trinquete ruff-');
  const enPath = mkdtempSync(join(tmpdir(), 'trinquete-path-'));
  ejecutable(join(enPath, 'uv'), '#!/bin/sh\n');
  assert.deepEqual(resolverBinario('ruff', 'back end', raiz, enPath), { cmd: join(enPath, 'uv'), args: ['run', 'ruff'] });
  ejecutable(join(raiz, 'back end/.venv/bin/ruff'), '#!/bin/sh\n');
  assert.deepEqual(resolverBinario('ruff', 'back end', raiz, enPath), {
    cmd: join(raiz, 'back end/.venv/bin/ruff'),
    args: [],
  });
});

// --- CLI ---

const FALSO = `#!${process.execPath}
const fs = require('node:fs');
if (process.argv.includes('--version')) { process.stdout.write(process.env.FALSO_VERSION || 'Version: 1.2.3\\n'); process.exit(0); }
if (process.env.FALSO_ARGS) fs.writeFileSync(process.env.FALSO_ARGS, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }));
if (process.env.FALSO_STDERR) process.stderr.write(process.env.FALSO_STDERR);
process.stdout.write(fs.readFileSync(process.env.FALSO_SALIDA, 'utf8'));
process.exit(1);
`;

const FUENTE = ['// archivo', 'let a = 1;', 'let b = 2;', 'let c = 3;', ''].join('\n');

function salidaOxlint(errores) {
  return JSON.stringify({
    diagnostics: errores.map(([code, linea]) => ({
      message: 'm',
      code,
      severity: 'error',
      filename: 'src/a.ts',
      labels: [{ span: { offset: 0, length: 1, line: linea, column: 1 } }],
    })),
    number_of_files: 1,
  });
}

// Repo temporal con espacios en la ruta y en `donde`, con un oxlint falso en node_modules/.bin de la raíz.
function repo({ donde = 'web app', config = true, linter = 'oxlint' } = {}) {
  const raiz = arbol({ [join(donde, 'src/a.ts')]: FUENTE }, 'trinquete con espacios-');
  ejecutable(join(raiz, 'node_modules/.bin', linter), FALSO);
  if (config) {
    mkdirSync(join(raiz, '.claude/dojo'), { recursive: true });
    writeFileSync(join(raiz, '.claude/dojo/trinquete.json'), JSON.stringify({ objetivos: [{ linter, donde }] }));
  }
  const salida = join(raiz, 'salida.json');
  const correr = (texto, extra = [], env = {}) => {
    writeFileSync(salida, texto);
    return spawnSync(process.execPath, [SCRIPT, ...extra], {
      cwd: raiz,
      encoding: 'utf8',
      env: { ...process.env, FALSO_SALIDA: salida, FALSO_ARGS: join(raiz, 'args.json'), ...env },
    });
  };
  return { raiz, donde, correr, baseline: join(raiz, '.claude/dojo/trinquete-baseline.json') };
}

const salidaDe = (r) => r.stdout + r.stderr;

test('CLI: sin config sale 2', () => {
  const { correr } = repo({ config: false });
  const r = correr(salidaOxlint([]));
  assert.equal(r.status, 2, salidaDe(r));
  assert.match(salidaDe(r), /trinquete\.json/);
});

test('CLI foco 4: sin baseline sale 2 con «falta el baseline: corre --actualizar»', () => {
  const { correr } = repo();
  const r = correr(salidaOxlint([['r1', 2]]));
  assert.equal(r.status, 2, salidaDe(r));
  assert.match(salidaDe(r), /falta el baseline: corre --actualizar/);
});

test('CLI foco 3: salida no JSON o vacía sale 2, nunca 0', () => {
  const { correr } = repo();
  assert.equal(correr(salidaOxlint([]), ['--actualizar']).status, 0);
  for (const texto of ['pnpm: warning\n{"diagnostics":[]}', '']) {
    const r = correr(texto);
    assert.equal(r.status, 2, salidaDe(r));
    const a = correr(texto, ['--actualizar']);
    assert.equal(a.status, 2, salidaDe(a));
  }
});

test('CLI foco 5: invoca el binario con args en arreglo, en `donde` con espacios; baseline con versión', () => {
  const { raiz, donde, correr, baseline } = repo();
  const r = correr(salidaOxlint([['r1', 2], ['r2', 3]]), ['--actualizar']);
  assert.equal(r.status, 0, salidaDe(r));
  const llamada = JSON.parse(readFileSync(join(raiz, 'args.json'), 'utf8'));
  assert.deepEqual(llamada.args, ['--format=json', '.']);
  assert.equal(llamada.cwd, realpathSync(join(raiz, donde)));
  const b = JSON.parse(readFileSync(baseline, 'utf8'));
  assert.equal(b.version, 1);
  assert.deepEqual(b.linters[`oxlint@${donde}`], {
    version: 'Version: 1.2.3',
    huellas: [`oxlint@${donde}|r1|let a = 1;`, `oxlint@${donde}|r2|let b = 2;`],
  });
});

test('CLI: nueva sale 1 y la lista; baja sale 0 con aviso; cambio de versión avisa', () => {
  const { correr } = repo({ donde: '.' });
  assert.equal(correr(salidaOxlint([['r1', 2], ['r2', 3]]), ['--actualizar']).status, 0);

  const igual = correr(salidaOxlint([['r1', 2], ['r2', 3]]));
  assert.equal(igual.status, 0, salidaDe(igual));

  const nueva = correr(salidaOxlint([['r1', 2], ['r2', 3], ['r3', 4]]));
  assert.equal(nueva.status, 1, salidaDe(nueva));
  assert.match(salidaDe(nueva), /r3\|let c = 3;/);
  assert.match(salidaDe(nueva), /src\/a\.ts:4/);

  const repetida = correr(salidaOxlint([['r1', 2], ['r1', 2], ['r2', 3]]));
  assert.equal(repetida.status, 1, salidaDe(repetida));

  const baja = correr(salidaOxlint([['r1', 2]]));
  assert.equal(baja.status, 0, salidaDe(baja));
  assert.match(salidaDe(baja), /bajaron 1/i);
  assert.match(salidaDe(baja), /--actualizar/);

  const version = correr(salidaOxlint([['r1', 2], ['r2', 3]]), [], { FALSO_VERSION: 'Version: 2.0.0\n' });
  assert.equal(version.status, 0, salidaDe(version));
  assert.match(salidaDe(version), /Version: 1\.2\.3.*Version: 2\.0\.0/s);
});

test('CLI: --actualizar se niega (1) si algo subió y no toca el baseline; con bajas lo reescribe', () => {
  const { correr, baseline } = repo();
  assert.equal(correr(salidaOxlint([['r1', 2]]), ['--actualizar']).status, 0);
  const antes = readFileSync(baseline, 'utf8');
  const r = correr(salidaOxlint([['r1', 2], ['r2', 3]]), ['--actualizar']);
  assert.equal(r.status, 1, salidaDe(r));
  assert.equal(readFileSync(baseline, 'utf8'), antes);
  const baja = correr(salidaOxlint([]), ['--actualizar']);
  assert.equal(baja.status, 0, salidaDe(baja));
  assert.deepEqual(Object.values(JSON.parse(readFileSync(baseline, 'utf8')).linters)[0].huellas, []);
});

test('CLI: linter ausente sale 2; config sin objetivos sale 2; linter no soportado sale 2', () => {
  const { raiz, correr } = repo();
  rmSync(join(raiz, 'node_modules'), { recursive: true });
  const r = correr(salidaOxlint([]), ['--actualizar'], { PATH: mkdtempSync(join(tmpdir(), 'trinquete-vacio-')) });
  assert.equal(r.status, 2, salidaDe(r));
  assert.match(salidaDe(r), /no se encontró oxlint/);
  assert.ok(!existsSync(join(raiz, '.claude/dojo/trinquete-baseline.json')));

  writeFileSync(join(raiz, '.claude/dojo/trinquete.json'), JSON.stringify({ objetivos: [] }));
  assert.equal(correr('').status, 2);
  writeFileSync(join(raiz, '.claude/dojo/trinquete.json'), JSON.stringify({ objetivos: [{ linter: 'eslint', donde: '.' }] }));
  assert.equal(correr('').status, 2);
  writeFileSync(join(raiz, '.claude/dojo/trinquete.json'), '{roto');
  assert.equal(correr('').status, 2);
});

test('CLI: baseline sin la entrada de un objetivo sale 2', () => {
  const { correr, baseline } = repo();
  mkdirSync(dirname(baseline), { recursive: true });
  writeFileSync(baseline, JSON.stringify({ version: 1, linters: {} }));
  const r = correr(salidaOxlint([]));
  assert.equal(r.status, 2, salidaDe(r));
  assert.match(salidaDe(r), /falta el baseline: corre --actualizar/);
});

// --- Fix ronda 1 ---

test('CLI: ruff sin archivos Python (`[]` con aviso en stderr) sale 2, también con --actualizar', () => {
  const { correr } = repo({ linter: 'ruff' });
  const env = { FALSO_STDERR: 'warning: No Python files found under the given path(s)\n' };
  const a = correr('[]', ['--actualizar'], env);
  assert.equal(a.status, 2, salidaDe(a));
  assert.match(salidaDe(a), /sin archivos/);
});

test('CLI: golangci-lint sin paquetes Go sale 2', () => {
  const { correr } = repo({ linter: 'golangci-lint' });
  const r = correr('{"Issues":null,"Report":{}}', ['--actualizar'], { FALSO_STDERR: 'level=error msg="no go files to analyze"\n' });
  assert.equal(r.status, 2, salidaDe(r));
});

test('CLI: archivo ilegible o línea fuera de rango sale 2 con «no se pudo leer»', () => {
  const { correr } = repo();
  const fuera = correr(salidaOxlint([['r1', 99]]), ['--actualizar']);
  assert.equal(fuera.status, 2, salidaDe(fuera));
  assert.match(salidaDe(fuera), /oxlint@web app: no se pudo leer web app\/src\/a\.ts:99/);
  const texto = salidaOxlint([['r1', 2]]).replace('src/a.ts', 'src/borrado.ts');
  const falta = correr(texto, ['--actualizar']);
  assert.equal(falta.status, 2, salidaDe(falta));
  assert.match(salidaDe(falta), /no se pudo leer web app\/src\/borrado\.ts:2/);
});

test('CLI: ruta absoluta (ruff) se lee y se lista relativa a la raíz', () => {
  const { raiz, donde, correr } = repo({ linter: 'ruff' });
  const abs = join(realpathSync(raiz), donde, 'src/a.ts');
  const diag = (code, row) => ({ code, filename: abs, location: { row, column: 1 } });
  assert.equal(correr(JSON.stringify([diag('F401', 2)]), ['--actualizar']).status, 0);
  const r = correr(JSON.stringify([diag('F401', 2), diag('E711', 4)]));
  assert.equal(r.status, 1, salidaDe(r));
  assert.match(salidaDe(r), /E711\|let c = 3; — web app\/src\/a\.ts:4/);
});

test('CLI: argumento desconocido sale 2', () => {
  const { correr } = repo();
  const r = correr(salidaOxlint([]), ['--otro']);
  assert.equal(r.status, 2, salidaDe(r));
  assert.match(salidaDe(r), /--otro/);
});
