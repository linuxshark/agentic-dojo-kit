import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectar, resumen as resumenCon } from './detectar.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));
const FIX = join(AQUI, 'fixtures');
const det = (nombre) => detectar(join(FIX, nombre));

function arbol(archivos) {
  const raiz = mkdtempSync(join(tmpdir(), 'detectar-'));
  for (const [ruta, texto] of Object.entries(archivos)) {
    mkdirSync(dirname(join(raiz, ruta)), { recursive: true });
    writeFileSync(join(raiz, ruta), texto);
  }
  return raiz;
}

test('forma estable: versión y raíz absoluta', () => {
  const d = det('vacio');
  assert.equal(d.version, 1);
  assert.equal(d.raiz, resolve(FIX, 'vacio'));
});

test('vacio: todo vacío', () => {
  const d = det('vacio');
  for (const campo of ['lenguajes', 'frameworks', 'gestores', 'linters', 'comandos', 'ci', 'noReconocido']) {
    assert.deepEqual(d[campo], [], campo);
  }
});

test('js-sveltekit-oxlint: sveltekit, oxlint, pnpm, typescript, scripts y CI', () => {
  const d = det('js-sveltekit-oxlint');
  assert.deepEqual(d.lenguajes, ['javascript', 'typescript']);
  assert.deepEqual(d.gestores, ['pnpm']);
  assert.ok(d.frameworks.some((f) => f.nombre === 'sveltekit' && f.donde === '.'));
  assert.ok(d.frameworks.some((f) => f.nombre === 'svelte' && f.donde === '.'));
  assert.deepEqual(d.linters, [{ nombre: 'oxlint', config: '.oxlintrc.json', donde: '.' }]);
  assert.deepEqual(
    d.comandos.find((c) => c.nombre === 'test'),
    { origen: 'package.json', donde: '.', nombre: 'test', comando: 'vitest run' },
  );
  assert.equal(d.comandos.length, 4);
  assert.deepEqual(d.ci, ['.github/workflows/test.yml']);
  assert.deepEqual(d.noReconocido, []);
});

test('python-django-ruff: django, ruff por [tool.ruff], uv, scripts y Makefile sin .PHONY', () => {
  const d = det('python-django-ruff');
  assert.deepEqual(d.lenguajes, ['python']);
  assert.deepEqual(d.gestores, ['uv']);
  assert.deepEqual(d.frameworks, [{ nombre: 'django', donde: '.' }]);
  assert.deepEqual(d.linters, [{ nombre: 'ruff', config: 'pyproject.toml', donde: '.' }]);
  assert.deepEqual(d.comandos, [
    { origen: 'Makefile', donde: '.', nombre: 'test', comando: 'make test' },
    { origen: 'Makefile', donde: '.', nombre: 'lint', comando: 'make lint' },
    { origen: 'pyproject.toml', donde: '.', nombre: 'pedidos', comando: 'pedidos.cli:main' },
  ]);
  assert.deepEqual(d.noReconocido, []);
});

test('go-simple: go y golangci-lint', () => {
  const d = det('go-simple');
  assert.deepEqual(d.lenguajes, ['go']);
  assert.deepEqual(d.frameworks, []);
  assert.deepEqual(d.gestores, []);
  assert.deepEqual(d.linters, [{ nombre: 'golangci-lint', config: '.golangci.yml', donde: '.' }]);
  assert.deepEqual(d.comandos, []);
});

test('monorepo-pnpm: frameworks por paquete con donde relativo', () => {
  const d = det('monorepo-pnpm');
  assert.deepEqual(d.lenguajes, ['javascript', 'typescript']);
  assert.deepEqual(d.gestores, ['pnpm']);
  assert.deepEqual(d.frameworks, [
    { nombre: 'nestjs', donde: 'apps/api' },
    { nombre: 'react', donde: 'apps/web' },
    { nombre: 'next', donde: 'apps/web' },
    { nombre: 'react', donde: 'packages/ui' },
  ]);
  assert.deepEqual(d.linters, [{ nombre: 'eslint', config: 'eslint.config.js', donde: 'apps/web' }]);
  assert.ok(d.comandos.some((c) => c.donde === '.' && c.nombre === 'test' && c.comando === 'pnpm -r test'));
  assert.ok(d.comandos.some((c) => c.donde === 'apps/web' && c.nombre === 'dev'));
  assert.ok(d.comandos.some((c) => c.donde === 'apps/api' && c.nombre === 'start'));
});

test('foco 1: no entra en node_modules, .venv, target ni otros ignorados; respeta profundidad 3', () => {
  const raiz = arbol({
    'package.json': '{"name":"shop"}',
    'node_modules/x/package.json': '{"dependencies":{"react":"1"}}',
    '.venv/lib/pyproject.toml': '[project]\ndependencies = ["flask"]\n',
    'target/Cargo.toml': '[package]\nname = "x"\n',
    'vendor/composer.json': '{"require":{"laravel/framework":"1"}}',
    'dist/package.json': '{"dependencies":{"vue":"1"}}',
    'build/package.json': '{"dependencies":{"vue":"1"}}',
    '.git/package.json': '{"dependencies":{"vue":"1"}}',
    'a/b/c/package.json': '{"dependencies":{"express":"1"}}',
    'a/b/c/d/package.json': '{"dependencies":{"astro":"1"}}',
  });
  try {
    const d = detectar(raiz);
    assert.deepEqual(d.lenguajes, ['javascript']);
    assert.deepEqual(d.frameworks, [{ nombre: 'express', donde: 'a/b/c' }]);
    assert.deepEqual(d.noReconocido, []);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('foco 2: manifiesto roto no lanza y queda en noReconocido con motivo', () => {
  const d = det('manifiesto-roto');
  const rutas = d.noReconocido.map((n) => n.ruta);
  assert.deepEqual(rutas, ['package.json', 'pyproject.toml']);
  assert.deepEqual(d.lenguajes, ['javascript', 'python']);
  for (const n of d.noReconocido) assert.match(n.motivo, /\S/);
  assert.match(d.noReconocido[0].motivo, /JSON/);
  assert.deepEqual(d.comandos, []);
  assert.deepEqual(d.frameworks, []);
});

test('foco 2: package.json que no es un objeto también va a noReconocido', () => {
  const raiz = arbol({ 'package.json': '[1, 2]', 'requirements.txt': 'flask==3\n' });
  try {
    const d = detectar(raiz);
    assert.deepEqual(d.noReconocido.map((n) => n.ruta), ['package.json']);
    assert.deepEqual(d.frameworks, [{ nombre: 'flask', donde: '.' }]);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('foco 5: «con espacios» se detecta igual, con espacios en donde', () => {
  const d = det('con espacios');
  assert.deepEqual(d.lenguajes, ['javascript']);
  assert.deepEqual(d.gestores, ['npm']);
  assert.deepEqual(d.frameworks, [
    { nombre: 'express', donde: '.' },
    { nombre: 'vue', donde: 'panel admin' },
  ]);
  assert.deepEqual(d.comandos, [{ origen: 'package.json', donde: '.', nombre: 'test', comando: 'node --test' }]);
});

test('otros marcadores: justfile, Taskfile, poetry, Cargo, Gemfile, composer, gradle', () => {
  const raiz = arbol({
    'justfile': 'set shell := ["bash", "-c"]\n# comentario\ntest arg="x":\n    cargo test\nbuild: test\n    cargo build\n',
    'Taskfile.yml': 'version: "3"\ntasks:\n  lint:\n    cmds:\n      - ruff check .\n  test:\n    cmds: [pytest]\n',
    'py/pyproject.toml': '[tool.poetry.dependencies]\npython = "^3.12"\nfastapi = "^0.115"\n\n[tool.poetry.scripts]\npagos = "pagos:main"\n',
    'py/poetry.lock': '',
    'rs/Cargo.toml': '[package]\nname = "pagos"\n',
    'rb/Gemfile': "source 'https://rubygems.org'\ngem 'rails', '~> 8.0'\n",
    'rb/.rubocop.yml': 'AllCops: {}\n',
    'php/composer.json': '{"require":{"laravel/framework":"^11"}}',
    'kt/build.gradle.kts': 'plugins { id("org.springframework.boot") version "3.4.0" }\n',
  });
  try {
    const d = detectar(raiz);
    assert.deepEqual(d.lenguajes, ['kotlin', 'php', 'python', 'ruby', 'rust']);
    assert.deepEqual(d.gestores, ['poetry']);
    assert.deepEqual(d.frameworks, [
      { nombre: 'spring-boot', donde: 'kt' },
      { nombre: 'laravel', donde: 'php' },
      { nombre: 'fastapi', donde: 'py' },
      { nombre: 'rails', donde: 'rb' },
    ]);
    assert.deepEqual(d.linters, [
      { nombre: 'rubocop', config: '.rubocop.yml', donde: 'rb' },
      { nombre: 'clippy', config: null, donde: 'rs' },
    ]);
    assert.deepEqual(d.comandos, [
      { origen: 'justfile', donde: '.', nombre: 'test', comando: 'just test' },
      { origen: 'justfile', donde: '.', nombre: 'build', comando: 'just build' },
      { origen: 'Taskfile.yml', donde: '.', nombre: 'lint', comando: 'task lint' },
      { origen: 'Taskfile.yml', donde: '.', nombre: 'test', comando: 'task test' },
      { origen: 'pyproject.toml', donde: 'py', nombre: 'pagos', comando: 'pagos:main' },
    ]);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('ruta inexistente no lanza: noReconocido con la raíz', () => {
  const d = detectar(join(FIX, 'no-existe'));
  assert.deepEqual(d.noReconocido.map((n) => n.ruta), ['.']);
});

test('CLI: --json emite la detección y sin --json un resumen en español', () => {
  const script = join(AQUI, 'detectar.mjs');
  const ruta = join(FIX, 'monorepo-pnpm');
  const json = spawnSync(process.execPath, [script, ruta, '--json'], { encoding: 'utf8' });
  assert.equal(json.status, 0, json.stderr);
  assert.deepEqual(JSON.parse(json.stdout), detectar(ruta));
  const texto = spawnSync(process.execPath, [script, join(FIX, 'con espacios')], { encoding: 'utf8' });
  assert.equal(texto.status, 0, texto.stderr);
  assert.match(texto.stdout, /^dojo-dev-kit · adopción +repo: con espacios$/m);
  assert.match(texto.stdout, /vue \(panel admin\)/);
  const explicito = spawnSync(process.execPath, [script, join(FIX, 'con espacios'), '--resumen'], { encoding: 'utf8' });
  assert.equal(explicito.stdout, texto.stdout);
});

const conArbol = (archivos, fn) => {
  const raiz = arbol(archivos);
  try {
    return fn(detectar(raiz));
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
};

test('workspaces de package.json: solo la raíz y los paquetes declarados', () => {
  conArbol({
    'package.json': '{"name":"tienda","workspaces":["packages/*"]}',
    'packages/core/package.json': '{"dependencies":{"react":"1"}}',
    'examples/vue-demo/package.json': '{"dependencies":{"vue":"1"}}',
    'test/fixtures/angular-app/package.json': '{"dependencies":{"@angular/core":"1"}}',
    'docs/package.json': '{"dependencies":{"astro":"1"}}',
    '.claude/worktrees/x/package.json': '{"dependencies":{"express":"1"}}',
  }, (d) => {
    assert.deepEqual(d.frameworks, [{ nombre: 'react', donde: 'packages/core' }]);
    assert.deepEqual(d.noReconocido, []);
  });
});

test('workspaces como objeto {packages} con patrón dir/**', () => {
  conArbol({
    'package.json': '{"workspaces":{"packages":["libs/**"]}}',
    'libs/a/b/package.json': '{"dependencies":{"vue":"1"}}',
    'otros/package.json': '{"dependencies":{"svelte":"1"}}',
  }, (d) => assert.deepEqual(d.frameworks, [{ nombre: 'vue', donde: 'libs/a/b' }]));
});

test('pnpm-workspace.yaml: paquetes no declarados no cuentan', () => {
  conArbol({
    'package.json': '{"name":"tienda"}',
    'pnpm-workspace.yaml': 'packages:\n  - "apps/*"\n  - \'!apps/viejo\'\n',
    'apps/web/package.json': '{"dependencies":{"next":"1"}}',
    'tools/x/package.json': '{"dependencies":{"svelte":"1"}}',
  }, (d) => assert.deepEqual(d.frameworks, [{ nombre: 'next', donde: 'apps/web' }]));
});

test('go.work: solo las rutas de use', () => {
  conArbol({
    'go.work': 'go 1.23\n\nuse (\n\t./svc/pagos\n)\n',
    'svc/pagos/go.mod': 'module example.com/pagos\n',
    'svc/pagos/.golangci.yml': 'linters: {}\n',
    'otro/Cargo.toml': '[package]\nname = "x"\n',
  }, (d) => {
    assert.deepEqual(d.lenguajes, ['go']);
    assert.deepEqual(d.linters, [{ nombre: 'golangci-lint', config: '.golangci.yml', donde: 'svc/pagos' }]);
  });
});

test('[tool.uv.workspace] members: solo los miembros', () => {
  conArbol({
    'pyproject.toml': '[project]\nname = "pedidos"\n\n[tool.uv.workspace]\nmembers = [\n  "pkgs/*",\n]\n',
    'pkgs/api/pyproject.toml': '[project]\ndependencies = ["fastapi"]\n',
    'scratch/requirements.txt': 'flask\n',
  }, (d) => assert.deepEqual(d.frameworks, [{ nombre: 'fastapi', donde: 'pkgs/api' }]));
});

test('sin workspaces: no entra en carpetas ocultas ni de ejemplos o fixtures', () => {
  conArbol({
    'src/app/package.json': '{"dependencies":{"react":"1"}}',
    'examples/x/package.json': '{"dependencies":{"vue":"1"}}',
    'example/package.json': '{"dependencies":{"vue":"1"}}',
    'fixtures/package.json': '{"dependencies":{"vue":"1"}}',
    'a/__fixtures__/package.json': '{"dependencies":{"vue":"1"}}',
    'testdata/package.json': '{"dependencies":{"vue":"1"}}',
    '.oculta/package.json': '{"dependencies":{"vue":"1"}}',
  }, (d) => assert.deepEqual(d.frameworks, [{ nombre: 'react', donde: 'src/app' }]));
});

test('pyproject válido con cadena multilínea y arreglos con líneas que empiezan por [', () => {
  conArbol({
    'pyproject.toml': [
      '[project]', 'name = "pagos"', 'description = """', '[Nota] algo', '"""',
      'dependencies = [', '  "fastapi>=0.115",', ']', '', '[tool.otro]', 'matriz = [', '  [1, 2],', '  [3, 4],', ']', '',
    ].join('\n'),
  }, (d) => {
    assert.deepEqual(d.noReconocido, []);
    assert.deepEqual(d.lenguajes, ['python']);
    assert.deepEqual(d.frameworks, [{ nombre: 'fastapi', donde: '.' }]);
  });
});

test('pyproject con arreglo o cadena multilínea sin cerrar va a noReconocido', () => {
  conArbol({ 'pyproject.toml': '[project]\ndependencies = [\n  "x",\n' }, (d) => {
    assert.deepEqual(d.noReconocido.map((n) => n.ruta), ['pyproject.toml']);
    assert.deepEqual(d.lenguajes, ['python']);
  });
  conArbol({ 'pyproject.toml': '[project]\ndescription = """\nalgo\n' }, (d) => {
    assert.deepEqual(d.noReconocido.map((n) => n.ruta), ['pyproject.toml']);
  });
});

test('package.json con BOM UTF-8 se lee', () => {
  conArbol({ 'package.json': '\uFEFF{"dependencies":{"react":"1"}}' }, (d) => {
    assert.deepEqual(d.noReconocido, []);
    assert.deepEqual(d.frameworks, [{ nombre: 'react', donde: '.' }]);
  });
});

test('CLI: argumento desconocido con -- sale 2 con mensaje', () => {
  const r = spawnSync(process.execPath, [join(AQUI, 'detectar.mjs'), '--jsno'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /argumento desconocido: --jsno/);
  assert.equal(r.stdout, '');
});

// ---------- Task 3: kit y recomendaciones ----------
import { evaluar } from './detectar.mjs';
import { readFileSync } from 'node:fs';

const REGLAS = JSON.parse(readFileSync(join(AQUI, 'recomendaciones.json'), 'utf8'));
const resumen = (d, opciones = {}) => resumenCon(d, { reglas: REGLAS, ...opciones });
const base = (extra) => ({ lenguajes: [], linters: [], kit: { thermos: 'falta' }, ...extra });
const ids = (d) => evaluar(d, REGLAS).map((r) => r.id);

test('kit: adoptado-viejo está adoptado y su copia no tiene versión', () => {
  const { kit } = det('adoptado-viejo');
  assert.equal(kit.adoptado, true);
  const c = kit.copias.find((x) => x.archivo === 'scripts/estado.mjs');
  assert.equal(c.estado, 'sin-version');
  assert.equal(c.version, null);
});

test('kit: proyecto sin .claude/dojo no está adoptado y sus copias faltan', () => {
  const { kit } = det('vacio');
  assert.equal(kit.adoptado, false);
  assert.ok(kit.copias.length > 0);
  assert.ok(kit.copias.every((c) => c.estado === 'falta'));
  assert.deepEqual(kit.choques, []);
});

test('kit: choques con skill y agente locales del mismo nombre', () => {
  const { choques } = det('con-implementa-local').kit;
  assert.ok(choques.some((c) => c.tipo === 'skill' && c.nombre === 'implementa-paquete'));
  assert.ok(choques.some((c) => c.tipo === 'agente' && c.nombre === 'qa'));
  assert.ok(!choques.some((c) => c.nombre === 'otro'));
});

test('kit: thermos en proyecto, global (DOJO_HOME) o falta', () => {
  const casa = arbol({ '.claude/skills/thermos/SKILL.md': 'x' });
  const proy = arbol({ '.claude/skills/thermos/SKILL.md': 'x' });
  const vacio = arbol({ 'a.txt': 'x' });
  const previo = process.env.DOJO_HOME;
  try {
    process.env.DOJO_HOME = casa;
    assert.equal(detectar(proy).kit.thermos, 'proyecto');
    assert.equal(detectar(vacio).kit.thermos, 'global');
    process.env.DOJO_HOME = join(vacio, 'nada');
    assert.equal(detectar(vacio).kit.thermos, 'falta');
  } finally {
    if (previo === undefined) delete process.env.DOJO_HOME;
    else process.env.DOJO_HOME = previo;
    for (const r of [casa, proy, vacio]) rmSync(r, { recursive: true, force: true });
  }
});

test('detectar rellena recomendaciones con la forma {id, motivo, fuente, accion}', () => {
  const rec = det('js-sveltekit-oxlint').recomendaciones;
  const r = rec.find((x) => x.id === 'maquina:anti-slop');
  assert.deepEqual(Object.keys(r).sort(), ['accion', 'fuente', 'id', 'linter', 'motivo']);
  assert.match(r.accion, /npx skills add dmmulroy\/anti-slop --skill install-anti-slop/);
});

test('evaluar: JS/TS con eslint incluye anti-slop y avisa de la convivencia', () => {
  const d = base({ lenguajes: ['javascript'], linters: [{ nombre: 'eslint' }] });
  assert.ok(ids(d).includes('maquina:anti-slop'));
  assert.match(evaluar(d, REGLAS).find((r) => r.id === 'maquina:anti-slop').motivo, /eslint/);
});

test('evaluar: Python sin ruff recomienda instalarlo; con ruff, solo el trinquete', () => {
  const sin = evaluar(base({ lenguajes: ['python'] }), REGLAS).find((r) => r.id === 'maquina:ruff');
  assert.match(sin.accion, /instalar/);
  const con = evaluar(base({ lenguajes: ['python'], linters: [{ nombre: 'ruff' }] }), REGLAS)
    .find((r) => r.id === 'maquina:ruff');
  assert.doesNotMatch(con.accion, /instalar/);
});

test('evaluar: Go recomienda golangci-lint; Rust y vacío caen en maquina:ninguna', () => {
  assert.ok(ids(base({ lenguajes: ['go'] })).includes('maquina:golangci-lint'));
  assert.ok(!ids(base({ lenguajes: ['go'] })).includes('maquina:ninguna'));
  assert.ok(ids(base({ lenguajes: ['rust'] })).includes('maquina:ninguna'));
  assert.ok(ids(base({})).includes('maquina:ninguna'));
});

test('evaluar: thermos solo si falta; global o proyecto lo silencian', () => {
  assert.ok(ids(base({ kit: { thermos: 'falta' } })).includes('thermos'));
  assert.ok(!ids(base({ kit: { thermos: 'global' } })).includes('thermos'));
  assert.ok(!ids(base({ kit: { thermos: 'proyecto' } })).includes('thermos'));
});

// adoptado-completo: la fixture trae lo estático (package.json, thermos, trinquete y baseline); las copias del kit se
// generan aquí con la marca de la versión actual, para que la fixture no quede vieja cada vez que cambia una fuente.
async function adoptadoCompleto({ baseline = true } = {}) {
  const { FUENTES_COPIABLES, RAIZ, conMarca, versionPlugin } = await import('./copias.mjs');
  const raiz = mkdtempSync(join(tmpdir(), 'adoptado-'));
  cpSync(join(FIX, 'adoptado-completo'), raiz, { recursive: true });
  for (const f of FUENTES_COPIABLES) {
    mkdirSync(dirname(join(raiz, f.destino)), { recursive: true });
    writeFileSync(join(raiz, f.destino), conMarca(readFileSync(join(RAIZ, f.origen), 'utf8'), versionPlugin(), f.tipo));
  }
  if (!baseline) rmSync(join(raiz, '.claude', 'dojo', 'trinquete-baseline.json'));
  return raiz;
}

test('adoptado-completo: copias al día, thermos en el proyecto y trinquete con baseline → sin recomendaciones', async () => {
  const raiz = await adoptadoCompleto();
  try {
    const d = detectar(raiz);
    assert.ok(d.kit.copias.every((c) => c.estado === 'al-dia'));
    assert.equal(d.kit.thermos, 'proyecto');
    assert.deepEqual(d.kit.trinquete, { objetivos: [{ linter: 'oxlint', donde: '.', baseline: true }] });
    assert.deepEqual(d.recomendaciones, []);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('adoptado-completo sin baseline → solo trinquete:baseline', async () => {
  const raiz = await adoptadoCompleto({ baseline: false });
  try {
    const d = detectar(raiz);
    assert.deepEqual(d.kit.trinquete.objetivos, [{ linter: 'oxlint', donde: '.', baseline: false }]);
    assert.deepEqual(d.recomendaciones.map((r) => r.id), ['trinquete:baseline']);
    assert.match(d.recomendaciones[0].accion, /node scripts\/trinquete\.mjs --actualizar/);
    assert.equal(d.recomendaciones[0].fuente, null);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('kit.trinquete: sin archivo, objetivos vacíos; ilegible, a noReconocido', () => {
  assert.deepEqual(det('vacio').kit.trinquete, { objetivos: [] });
  const raiz = arbol({ '.claude/dojo/trinquete.json': '{ roto' });
  try {
    const d = detectar(raiz);
    assert.deepEqual(d.kit.trinquete, { objetivos: [] });
    assert.ok(d.noReconocido.some((n) => n.ruta === '.claude/dojo/trinquete.json'));
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('JS + Rust: anti-slop y maquina:ninguna con lenguajes [rust]', () => {
  const raiz = arbol({ 'package.json': '{"name":"web"}', 'motor/Cargo.toml': '[package]\nname = "motor"\n' });
  try {
    const rec = detectar(raiz).recomendaciones;
    assert.ok(rec.some((r) => r.id === 'maquina:anti-slop'));
    assert.deepEqual(rec.find((r) => r.id === 'maquina:ninguna')?.lenguajes, ['rust']);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('evaluar: un objetivo del trinquete con baseline silencia su máquina', () => {
  const trinquete = (linter, baseline) => ({ thermos: 'global', trinquete: { objetivos: [{ linter, donde: '.', baseline }] } });
  assert.deepEqual(ids(base({ lenguajes: ['python'], linters: [{ nombre: 'ruff' }], kit: trinquete('ruff', true) })), []);
  assert.deepEqual(ids(base({ lenguajes: ['go'], kit: trinquete('golangci-lint', false) })), ['trinquete:baseline']);
  assert.deepEqual(ids(base({ lenguajes: ['go'], kit: trinquete('ruff', true) })), ['maquina:golangci-lint']);
});

test('maquina:ninguna cubre lo que no cubre ninguna regla de máquina por lenguaje', () => {
  const cubiertos = REGLAS.filter((r) => r.id.startsWith('maquina:') && r.cuando.tipo === 'lenguaje')
    .flatMap((r) => r.cuando.valores);
  for (const l of cubiertos) assert.ok(!ids(base({ lenguajes: [l] })).includes('maquina:ninguna'), l);
  const rec = evaluar(base({ lenguajes: ['ruby', 'python'] }), REGLAS).find((r) => r.id === 'maquina:ninguna');
  assert.deepEqual(rec.lenguajes, ['ruby']);
});

// ---------- resumen ----------

const sinAnsi = (t) => assert.ok(!t.includes('\x1b['));
const cabo = (t, ancho = 72) => t.split('\n').forEach((l) => assert.ok([...l].length <= ancho, `${[...l].length}: ${l}`));

test('resumen: monorepo-pnpm trae cabecera, Stack, Recomendado y la fuente', () => {
  const t = resumen(detectar(join(FIX, 'monorepo-pnpm')));
  assert.match(t, /^dojo-dev-kit · adopción +repo: monorepo-pnpm\n─{72}\n/);
  assert.match(t, /^Stack +.*nestjs \(apps\/api\)/m);
  assert.match(t, /^Recomendado$/m);
  assert.match(t, /anti-slop \(oxlint\)/);
  assert.match(t, /convive con eslint/);
  assert.match(t, /cursor\/plugins|dmmulroy\/anti-slop/);
  assert.match(t, /^Kit +○ sin adoptar/m);
  assert.match(t, /^Se copiará +scripts\/estado\.mjs(\n +| · )2 revisores thermo$/m);
  assert.match(t, /^Choques +ninguno$/m);
  cabo(t);
  sinAnsi(t);
});

test('resumen: el thermos que falta se recomienda con su fuente cursor/plugins', () => {
  const home = mkdtempSync(join(tmpdir(), 'casa-'));
  const previo = process.env.DOJO_HOME;
  process.env.DOJO_HOME = home;
  try {
    const t = resumen(detectar(join(FIX, 'monorepo-pnpm')));
    assert.match(t, /thermos +○ falta/);
    assert.match(t, /● thermos +revisión de cierre/);
    assert.match(t, /cursor\/plugins/);
    cabo(t);
  } finally {
    if (previo === undefined) delete process.env.DOJO_HOME; else process.env.DOJO_HOME = previo;
    rmSync(home, { recursive: true, force: true });
  }
});

test('resumen: adoptado-completo muestra adoptado, proyecto y nada pendiente', async () => {
  const raiz = await adoptadoCompleto();
  try {
    const t = resumen(detectar(raiz));
    assert.match(t, /● adoptado/);
    assert.match(t, /thermos +● proyecto/);
    assert.match(t, /^Recomendado {2}nada pendiente$/m);
    assert.match(t, /^Se copiará +nada$/m);
    cabo(t);
    sinAnsi(t);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('resumen: JS + Rust muestra ○ rust sin máquina soportada; sin baseline, el trinquete', () => {
  const raiz = arbol({ 'package.json': '{"name":"web"}', 'motor/Cargo.toml': '[package]\nname = "motor"\n' });
  try {
    const t = resumen(detectar(raiz));
    assert.match(t, /○ rust +sin máquina soportada/);
    cabo(t);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
  const d = base({ lenguajes: ['go'], frameworks: [], gestores: [], noReconocido: [], kit: { adoptado: true, copias: [], choques: [], thermos: 'global', trinquete: { objetivos: [{ linter: 'golangci-lint', donde: '.', baseline: false }] } } });
  d.raiz = '/x/tienda';
  d.recomendaciones = evaluar(d, REGLAS);
  assert.match(resumen(d), /● trinquete +falta el baseline/);
});

test('resumen: respeta el ancho pedido y parte con sangría alineada', () => {
  const d = detectar(join(FIX, 'monorepo-pnpm'));
  const t = resumen(d, { ancho: 50 });
  cabo(t, 50);
  assert.match(t, /^─{50}$/m);
  assert.match(t, /\n {12}\S/);
});

// ---------- ola final ----------

const conPyproject = (pyproject, fn, extra = {}) => conArbol({ 'pyproject.toml': pyproject, ...extra }, fn);
const RUFF_SIN_CONFIG = { nombre: 'ruff', config: null, donde: '.' };

test('ruff instalado sin config: [dependency-groups] dev en la fixture → config null y recomendación con accion', () => {
  const d = det('python-ruff-dependencia');
  assert.deepEqual(d.linters, [RUFF_SIN_CONFIG]);
  const r = d.recomendaciones.find((x) => x.id === 'maquina:ruff');
  assert.doesNotMatch(r.accion, /instalar/);
  assert.equal(r.crear, undefined);
  assert.equal(r.accion, REGLAS.find((x) => x.id === 'maquina:ruff').accion);
});

test('ruff instalado sin config: optional-dependencies, poetry group, uv dev-dependencies y requirements*.txt', () => {
  const casos = [
    ['[project]\nname = "a"\n\n[project.optional-dependencies]\nlint = ["ruff>=0.6"]\n', {}],
    ['[tool.poetry.group.dev.dependencies]\nruff = "^0.6"\n', {}],
    ['[tool.uv]\ndev-dependencies = [\n  "ruff>=0.6",\n]\n', {}],
    ['[project]\nname = "a"\n', { 'requirements-dev.txt': 'pytest\nruff==0.6.0 # lint\n' }],
    ['[project]\nname = "a"\n', { 'requirements.txt': 'Ruff>=0.6\n' }],
  ];
  for (const [py, extra] of casos) conPyproject(py, (d) => assert.deepEqual(d.linters, [RUFF_SIN_CONFIG], py), extra);
  conArbol({ 'requirements.txt': 'ruff\n' }, (d) => assert.deepEqual(d.linters, [RUFF_SIN_CONFIG]));
});

test('ruff: ni en dependencias ni con config no cuenta; una dependencia no pisa su config', () => {
  conPyproject('[project]\nname = "a"\ndependencies = ["ruffian"]\n', (d) => assert.deepEqual(d.linters, []));
  conPyproject('[dependency-groups]\ndev = ["ruff"]\n\n[tool.ruff]\nline-length = 90\n', (d) => {
    assert.deepEqual(d.linters, [{ nombre: 'ruff', config: 'pyproject.toml', donde: '.' }]);
  });
});

test('golangci-lint sin config: se reconoce en go.mod o tools.go sin ejecutar nada', () => {
  const mod = 'module example.com/x\n\ngo 1.23\n\nrequire github.com/golangci/golangci-lint v1.62.0\n';
  conArbol({ 'go.mod': mod }, (d) => assert.deepEqual(d.linters, [{ nombre: 'golangci-lint', config: null, donde: '.' }]));
  conArbol({
    'go.mod': 'module example.com/x\n',
    'tools.go': '//go:build tools\n\npackage tools\n\nimport _ "github.com/golangci/golangci-lint/cmd/golangci-lint"\n',
  }, (d) => assert.deepEqual(d.linters, [{ nombre: 'golangci-lint', config: null, donde: '.' }]));
  conArbol({ 'go.mod': 'module example.com/x\n' }, (d) => assert.deepEqual(d.linters, []));
});

test('golangci-lint no reconocido: accionSinLinter pide instalarlo y crear un .golangci.yml mínimo (contenido en el JSON)', () => {
  conArbol({ 'go.mod': 'module example.com/x\n' }, (d) => {
    const r = d.recomendaciones.find((x) => x.id === 'maquina:golangci-lint');
    assert.match(r.accion, /instalar/);
    assert.match(r.accion, /\.golangci\.yml/);
    assert.deepEqual(r.crear, { ruta: '.golangci.yml', contenido: 'version: "2"\nlinters:\n  default: standard\n' });
  });
  conArbol({ 'go.mod': 'module example.com/x\n', '.golangci.yml': 'version: "2"\n' }, (d) => {
    const r = d.recomendaciones.find((x) => x.id === 'maquina:golangci-lint');
    assert.doesNotMatch(r.accion, /instalar/);
    assert.equal(r.crear, undefined);
  });
});

test('evaluar devuelve linter cuando la regla lo tiene y no lo inventa cuando no', () => {
  const rec = evaluar(base({ lenguajes: ['python', 'go'] }), REGLAS);
  assert.equal(rec.find((r) => r.id === 'maquina:ruff').linter, 'ruff');
  assert.equal(rec.find((r) => r.id === 'maquina:golangci-lint').linter, 'golangci-lint');
  assert.ok(!('linter' in evaluar(base({}), REGLAS).find((r) => r.id === 'thermos')));
});

test('bun.lock y bun.lockb se reconocen como bun', () => {
  conArbol({ 'package.json': '{}', 'bun.lock': '{}' }, (d) => assert.deepEqual(d.gestores, ['bun']));
  conArbol({ 'package.json': '{}', 'bun.lockb': '' }, (d) => assert.deepEqual(d.gestores, ['bun']));
});

test('kit.copias: scripts/trinquete.mjs solo es pendiente si el trinquete tiene objetivos', () => {
  const archivos = (d) => d.kit.copias.map((c) => c.archivo);
  assert.ok(!archivos(det('vacio')).includes('scripts/trinquete.mjs'));
  assert.ok(archivos(det('vacio')).includes('scripts/estado.mjs'));
  conArbol({ '.claude/dojo/trinquete.json': '{"objetivos":[{"linter":"ruff","donde":"."}]}' }, (d) => {
    const c = d.kit.copias.find((x) => x.archivo === 'scripts/trinquete.mjs');
    assert.equal(c.estado, 'falta');
  });
});

test('resumen: reglas es obligatoria (la función es pura) y el repo vacío muestra ○ (ninguno)', () => {
  assert.throws(() => resumenCon(det('vacio')), /reglas/);
  const t = resumen(det('vacio'));
  assert.match(t, /^ {2}○ \(ninguno\) +sin máquina soportada$/m);
  assert.doesNotMatch(t, /sin lenguaje reconocido/);
});
