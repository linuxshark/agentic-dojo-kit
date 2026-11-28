// Detector de stack: lenguajes, frameworks, gestores, linters, comandos y CI de un proyecto.
// Solo lee el sistema de archivos: sin red y sin ejecutar nada del proyecto.
// Uso: node detectar.mjs [ruta] [--json | --resumen]
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FUENTES_COPIABLES, RAIZ as RAIZ_PLUGIN, estadoCopia, leerMarca } from './copias.mjs';

export const PROFUNDIDAD = 3;
export const IGNORADOS = new Set(['node_modules', '.git', 'dist', 'build', 'vendor', '.venv', 'target']);
// Sin workspaces se saltan además las carpetas ocultas y estas de ejemplos o datos de prueba.
export const DE_EJEMPLO = new Set(['fixtures', '__fixtures__', 'testdata', 'examples', 'example']);

const FRAMEWORKS_JS = [
  ['react', 'react'], ['next', 'next'], ['svelte', 'svelte'], ['@sveltejs/kit', 'sveltekit'], ['vue', 'vue'],
  ['nuxt', 'nuxt'], ['@angular/core', 'angular'], ['astro', 'astro'], ['express', 'express'],
  ['@nestjs/core', 'nestjs'],
];
const FRAMEWORKS_PY = ['django', 'flask', 'fastapi'];
const LOCKS = [
  ['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn'], ['package-lock.json', 'npm'], ['bun.lockb', 'bun'], ['bun.lock', 'bun'],
  ['uv.lock', 'uv'], ['poetry.lock', 'poetry'], ['Pipfile.lock', 'pipenv'],
];
// [linter, prueba sobre el nombre de archivo]; ruff por [tool.ruff] y clippy por Cargo.toml van aparte.
const LINTERS = [
  ['oxlint', (a) => a === '.oxlintrc.json' || a.startsWith('oxlint.config.')],
  ['eslint', (a) => a.startsWith('eslint.config.') || a.startsWith('.eslintrc')],
  ['ruff', (a) => a === 'ruff.toml' || a === '.ruff.toml'],
  ['golangci-lint', (a) => a.startsWith('.golangci.')],
  ['rubocop', (a) => a === '.rubocop.yml'],
];
const CI_FIJOS = ['.gitlab-ci.yml', '.circleci/config.yml', 'Jenkinsfile', 'bitbucket-pipelines.yml',
  'azure-pipelines.yml'];

const porCodigo = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const mensaje = (e) => (e && e.message ? e.message.split('\n')[0] : String(e));

// ---------- recorrido ----------

function listar(abs) {
  return readdirSync(abs, { withFileTypes: true }).sort((a, b) => porCodigo(a.name, b.name));
}

const saltable = (nombre) => IGNORADOS.has(nombre) || nombre.startsWith('.') || DE_EJEMPLO.has(nombre);
const unir = (rel, nombre) => (rel ? `${rel}/${nombre}` : nombre);

// Una carpeta como { rel, archivos, subcarpetas } o null si no se puede leer (queda en noReconocido).
function abrir(raiz, rel, acc) {
  try {
    const entradas = listar(rel ? join(raiz, rel) : raiz);
    return {
      rel,
      archivos: new Set(entradas.filter((e) => e.isFile()).map((e) => e.name)),
      subcarpetas: entradas.filter((e) => e.isDirectory()).map((e) => e.name),
    };
  } catch (e) {
    acc.noReconocido.push({ ruta: rel || '.', motivo: `no se pudo leer la carpeta: ${mensaje(e)}` });
    return null;
  }
}

// Carpetas a analizar: la raíz y sus paquetes declarados si hay workspaces; si no, todo hasta PROFUNDIDAD
// (preorden, nombres ordenados) sin entrar en saltables. Los enlaces simbólicos no se siguen.
function recorrer(raiz, acc) {
  const base = abrir(raiz, '', acc);
  if (!base) return [];
  const patrones = workspaces(raiz, base);
  if (patrones) {
    const rels = [...new Set(patrones.flatMap((p) => expandir(raiz, p)))].filter(Boolean).sort(porCodigo);
    return [base, ...rels.map((rel) => abrir(raiz, rel, acc)).filter(Boolean)];
  }
  const carpetas = [];
  const visitar = (carpeta, nivel) => {
    carpetas.push(carpeta);
    if (nivel >= PROFUNDIDAD) return;
    for (const n of carpeta.subcarpetas) {
      if (saltable(n)) continue;
      const hija = abrir(raiz, unir(carpeta.rel, n), acc);
      if (hija) visitar(hija, nivel + 1);
    }
  };
  visitar(base, 0);
  return carpetas;
}

// ---------- workspaces ----------

function leerCrudo(abs) {
  try {
    return readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
  } catch {
    return null;
  }
}

// Patrones de paquetes declarados en la raíz, o null si no hay workspaces. Los errores de lectura los informa
// después el analizador de cada manifiesto.
function workspaces(raiz, base) {
  const patrones = [];
  let declarados = false;
  const anotar = (lista) => {
    declarados = true;
    for (const p of lista) if (typeof p === 'string' && !p.startsWith('!')) patrones.push(p);
  };
  if (base.archivos.has('package.json')) {
    try {
      const w = JSON.parse(leerCrudo(join(raiz, 'package.json')) ?? '')?.workspaces;
      if (Array.isArray(w)) anotar(w);
      else if (Array.isArray(w?.packages)) anotar(w.packages);
    } catch { /* roto: lo informa analizarJs */ }
  }
  if (base.archivos.has('pnpm-workspace.yaml')) {
    anotar(procesarPnpmWorkspace(leerCrudo(join(raiz, 'pnpm-workspace.yaml')) ?? ''));
  }
  if (base.archivos.has('go.work')) anotar(procesarGoWork(leerCrudo(join(raiz, 'go.work')) ?? ''));
  if (base.archivos.has('pyproject.toml')) {
    try {
      const miembros = procesarPyproject(leerCrudo(join(raiz, 'pyproject.toml')) ?? '').miembrosUv;
      if (miembros) anotar(miembros);
    } catch { /* roto: lo informa analizarPython */ }
  }
  return declarados ? patrones : null;
}

const sinComillas = (s) => s.trim().replace(/^(["'])(.*)\1$/, '$2');

// Elementos `- x` bajo `packages:` de pnpm-workspace.yaml.
function procesarPnpmWorkspace(texto) {
  const lista = [];
  let dentro = false;
  for (const linea of texto.split('\n').map((l) => l.replace(/\r$/, '').replace(/\s+#.*$/, ''))) {
    if (/^packages:\s*$/.test(linea)) { dentro = true; continue; }
    if (!dentro || linea.trim() === '') continue;
    const m = /^\s+-\s+(.+)$/.exec(linea);
    if (m) lista.push(sinComillas(m[1]));
    else if (/^\S/.test(linea)) dentro = false;
  }
  return lista;
}

// Rutas de `use ./x` y de bloques `use ( … )` de go.work.
function procesarGoWork(texto) {
  const lista = [];
  let bloque = false;
  for (const linea of texto.split('\n').map((l) => l.replace(/\/\/.*$/, '').trim())) {
    if (bloque) {
      if (linea === ')') bloque = false;
      else if (linea) lista.push(sinComillas(linea));
    } else if (/^use\s*\($/.test(linea)) bloque = true;
    else if (/^use\s+\S/.test(linea)) lista.push(sinComillas(linea.slice(3)));
  }
  return lista;
}

// Expande un patrón de workspace (`dir/*`, `dir/**`, `*` dentro de un segmento, o ruta literal) a carpetas
// existentes relativas a la raíz. `**` baja como mucho PROFUNDIDAD niveles y salta las carpetas saltables.
function expandir(raiz, patron) {
  const segmentos = patron.replace(/^\.\//, '').replace(/\/+$/, '').split('/').filter((s) => s && s !== '.');
  const hijas = (rel) => {
    try {
      return listar(rel ? join(raiz, rel) : raiz).filter((e) => e.isDirectory()).map((e) => e.name);
    } catch {
      return [];
    }
  };
  let actuales = [''];
  for (const seg of segmentos) {
    const siguientes = [];
    for (const rel of actuales) {
      if (seg === '**') {
        const bajar = (r, nivel) => {
          siguientes.push(r);
          if (nivel < PROFUNDIDAD) for (const n of hijas(r)) if (!saltable(n)) bajar(unir(r, n), nivel + 1);
        };
        bajar(rel, 0);
      } else if (seg.includes('*')) {
        const re = new RegExp(`^${seg.split('*').map((t) => t.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')}$`);
        for (const n of hijas(rel)) if (re.test(n) && !n.startsWith('.')) siguientes.push(unir(rel, n));
      } else if (hijas(rel).includes(seg)) {
        siguientes.push(unir(rel, seg));
      }
    }
    actuales = siguientes;
  }
  return actuales;
}

// ---------- lectura de manifiestos ----------

function leerTexto(ctx, nombre) {
  try {
    return readFileSync(join(ctx.raiz, ctx.rel, nombre), 'utf8').replace(/^\uFEFF/, '');
  } catch (e) {
    rechazar(ctx, nombre, `no se pudo leer: ${mensaje(e)}`);
    return null;
  }
}

function rechazar(ctx, nombre, motivo) {
  ctx.acc.noReconocido.push({ ruta: ctx.rel ? `${ctx.rel}/${nombre}` : nombre, motivo });
}

// Lee y procesa cada manifiesto una sola vez por carpeta; un fallo queda en noReconocido y devuelve null.
function manifiesto(ctx, nombre, procesar) {
  if (!ctx.archivos.has(nombre)) return null;
  if (ctx.cache.has(nombre)) return ctx.cache.get(nombre);
  let valor = null;
  const texto = leerTexto(ctx, nombre);
  if (texto !== null) {
    try {
      valor = procesar(texto);
    } catch (e) {
      rechazar(ctx, nombre, mensaje(e));
    }
  }
  ctx.cache.set(nombre, valor);
  return valor;
}

function procesarPackageJson(texto) {
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch (e) {
    throw new Error(`JSON inválido: ${mensaje(e)}`);
  }
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw new Error('JSON válido pero no es un objeto');
  const deps = new Set();
  for (const campo of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    if (datos[campo] && typeof datos[campo] === 'object') for (const n of Object.keys(datos[campo])) deps.add(n);
  }
  const scripts = datos.scripts && typeof datos.scripts === 'object' ? datos.scripts : {};
  return { deps, scripts: Object.entries(scripts).filter(([, v]) => typeof v === 'string') };
}

function procesarComposer(texto) {
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch (e) {
    throw new Error(`JSON inválido: ${mensaje(e)}`);
  }
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw new Error('JSON válido pero no es un objeto');
  return new Set(['require', 'require-dev'].flatMap((c) => Object.keys(datos[c] ?? {})));
}

// Escanea un trozo de valor TOML siguiendo el estado entre líneas: cadena multilínea abierta (`"""`/`'''`) y
// profundidad de corchetes. Entrega a `recoger(cadena, profundidad)` cada cadena de una línea; para en `#`.
function escanear(texto, est, recoger) {
  let i = 0;
  while (i < texto.length) {
    if (est.multi) {
      const fin = texto.indexOf(est.multi, i);
      if (fin === -1) return;
      i = fin + 3;
      est.multi = null;
      continue;
    }
    const c = texto[i];
    if (c === '#') return;
    if (texto.startsWith('"""', i) || texto.startsWith("'''", i)) {
      est.multi = texto.slice(i, i + 3);
      i += 3;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      let s = '';
      while (j < texto.length && texto[j] !== c) {
        if (c === '"' && texto[j] === '\\') j += 1;
        s += texto[j] ?? '';
        j += 1;
      }
      recoger(s, est.prof);
      i = j + 1;
    } else {
      if (c === '[') est.prof += 1;
      else if (c === ']') est.prof = Math.max(0, est.prof - 1);
      i += 1;
    }
  }
}

const nombreRequisito = (req) => (/^\s*([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(req)?.[1] ?? '').toLowerCase();

// pyproject.toml por líneas (sin parser TOML): [project] dependencies, [tool.poetry.dependencies], las de desarrollo
// (`dev`: [dependency-groups], [project.optional-dependencies], grupos de poetry, [tool.uv] dev-dependencies),
// [project.scripts], [tool.poetry.scripts], [tool.uv.workspace] members y si existe [tool.ruff] o una subsección.
// Solo un encabezado `[` real (fuera de cadenas y arreglos) mal formado, o una cadena/arreglo sin cerrar, lo rechaza.
function procesarPyproject(texto) {
  const r = { deps: new Set(), dev: new Set(), scripts: [], ruff: false, miembrosUv: null };
  const est = { multi: null, prof: 0 };
  let seccion = null;
  let recoger = () => {};
  texto.split('\n').forEach((cruda, i) => {
    const linea = cruda.replace(/\r$/, '');
    if (est.multi || est.prof > 0) {
      escanear(linea, est, recoger);
      return;
    }
    const limpia = linea.trim();
    if (limpia === '' || limpia.startsWith('#')) return;
    if (limpia.startsWith('[')) {
      const m = /^\[\[?\s*([A-Za-z0-9_.\-"' ]+?)\s*\]\]?\s*(#.*)?$/.exec(limpia);
      if (!m) throw new Error(`encabezado de sección inválido en la línea ${i + 1}`);
      seccion = m[1].replace(/["' ]/g, '');
      if (seccion === 'tool.ruff' || seccion.startsWith('tool.ruff.')) r.ruff = true;
      return;
    }
    const clave = /^("?)([A-Za-z0-9_.-]+)\1\s*=\s*(.*)$/.exec(limpia);
    if (!clave) return;
    const [, , nombre, valor] = clave;
    recoger = () => {};
    if (seccion === 'project' && nombre === 'dependencies') {
      recoger = (s, prof) => { if (prof > 0) r.deps.add(nombreRequisito(s)); };
    } else if (seccion === 'tool.uv.workspace' && nombre === 'members') {
      r.miembrosUv = [];
      recoger = (s, prof) => { if (prof > 0) r.miembrosUv.push(s); };
    } else if (seccion === 'tool.poetry.dependencies') {
      r.deps.add(nombre.toLowerCase());
    } else if (/^tool\.poetry\.(group\..+\.|dev-)dependencies$/.test(seccion)) {
      r.dev.add(nombre.toLowerCase());
    } else if (seccion === 'dependency-groups' || seccion === 'project.optional-dependencies'
      || (seccion === 'tool.uv' && nombre === 'dev-dependencies')) {
      recoger = (s, prof) => { if (prof > 0) r.dev.add(nombreRequisito(s)); };
    } else if (seccion === 'project.scripts' || seccion === 'tool.poetry.scripts') {
      let primera = true;
      recoger = (s, prof) => {
        if (prof === 0 && primera) r.scripts.push([nombre, s]);
        primera = false;
      };
    }
    escanear(valor, est, recoger);
  });
  if (est.multi) throw new Error(`cadena multilínea ${est.multi} sin cerrar`);
  if (est.prof > 0) throw new Error('arreglo sin cerrar');
  return r;
}

function procesarRequirements(texto) {
  return new Set(texto.split('\n').map((l) => l.replace(/#.*/, '')).map(nombreRequisito).filter(Boolean));
}

// Objetivos `nombre:` de un Makefile; quedan fuera `.PHONY` y similares, patrones y asignaciones `:=`.
function procesarMakefile(texto) {
  const nombres = [];
  for (const linea of texto.split('\n')) {
    const m = /^([A-Za-z0-9_][A-Za-z0-9_./-]*)\s*:(?!=)/.exec(linea);
    if (m && !nombres.includes(m[1])) nombres.push(m[1]);
  }
  return nombres;
}

// Recetas de un justfile: líneas sin sangría `nombre [params]:`, sin `set`/`alias`/asignaciones `:=`.
function procesarJustfile(texto) {
  const nombres = [];
  for (const linea of texto.split('\n')) {
    const m = /^@?([A-Za-z0-9_-]+)(?:\s+[^:]*?)?\s*:(?!=)/.exec(linea);
    if (m && !nombres.includes(m[1])) nombres.push(m[1]);
  }
  return nombres;
}

// Claves directas bajo `tasks:` de un Taskfile.yml (la sangría la fija la primera).
function procesarTaskfile(texto) {
  const nombres = [];
  let dentro = false;
  let sangria = null;
  for (const linea of texto.split('\n').map((l) => l.replace(/\r$/, ''))) {
    if (/^tasks:\s*(#.*)?$/.test(linea)) { dentro = true; continue; }
    if (!dentro || linea.trim() === '' || linea.trim().startsWith('#')) continue;
    if (/^\S/.test(linea)) { dentro = false; continue; }
    const m = /^(\s+)([A-Za-z0-9_.:-]+?):(\s|$)/.exec(linea);
    if (!m) continue;
    sangria ??= m[1];
    if (m[1] === sangria) nombres.push(m[2]);
  }
  return nombres;
}

// ---------- analizadores por carpeta ----------

const donde = (ctx) => ctx.rel || '.';

function anotarFramework(ctx, nombre) {
  const d = donde(ctx);
  if (!ctx.acc.frameworks.some((f) => f.nombre === nombre && f.donde === d)) {
    ctx.acc.frameworks.push({ nombre, donde: d });
  }
}

function analizarJs(ctx) {
  if (ctx.archivos.has('package.json')) ctx.acc.lenguajes.add('javascript');
  const pkg = manifiesto(ctx, 'package.json', procesarPackageJson);
  if (pkg) {
    for (const [dep, nombre] of FRAMEWORKS_JS) if (pkg.deps.has(dep)) anotarFramework(ctx, nombre);
  }
  if (ctx.archivos.has('tsconfig.json')) ctx.acc.lenguajes.add('typescript');
}

function analizarPython(ctx) {
  const deps = new Set();
  const py = manifiesto(ctx, 'pyproject.toml', procesarPyproject);
  if (py) for (const d of py.deps) deps.add(d);
  const requirements = [...ctx.archivos].filter((a) => /^requirements.*\.txt$/.test(a));
  for (const a of requirements) {
    const r = manifiesto(ctx, a, procesarRequirements);
    if (r) for (const d of r) deps.add(d);
  }
  // Herramientas instaladas aunque no tengan config: dependencias normales o de desarrollo.
  ctx.herramientasPy = new Set([...deps, ...(py?.dev ?? [])]);
  const setup = manifiesto(ctx, 'setup.py', (t) => t);
  // El archivo es marcador: aunque esté roto (y quede en noReconocido) cuenta para el lenguaje.
  if (ctx.archivos.has('pyproject.toml') || requirements.length || ctx.archivos.has('setup.py')) {
    ctx.acc.lenguajes.add('python');
  }
  for (const fw of FRAMEWORKS_PY) {
    if (deps.has(fw) || (setup && new RegExp(`['"]${fw}\\b`, 'i').test(setup))) anotarFramework(ctx, fw);
  }
}

function analizarOtros(ctx) {
  const { acc, archivos } = ctx;
  if (archivos.has('go.mod')) acc.lenguajes.add('go');
  if (archivos.has('Cargo.toml')) acc.lenguajes.add('rust');
  if (archivos.has('Gemfile')) acc.lenguajes.add('ruby');
  const gemfile = manifiesto(ctx, 'Gemfile', (t) => t);
  if (gemfile !== null) {
    if (/^\s*gem\s+['"]rails['"]/m.test(gemfile)) anotarFramework(ctx, 'rails');
  }
  if (archivos.has('composer.json')) acc.lenguajes.add('php');
  const composer = manifiesto(ctx, 'composer.json', procesarComposer);
  if (composer) {
    if (composer.has('laravel/framework')) anotarFramework(ctx, 'laravel');
  }
  const jvm = [['pom.xml', 'java'], ['build.gradle', 'java'], ['build.gradle.kts', 'kotlin']];
  for (const [archivo, lenguaje] of jvm) {
    if (archivos.has(archivo)) acc.lenguajes.add(lenguaje);
    const texto = manifiesto(ctx, archivo, (t) => t);
    if (texto === null) continue;
    if (/spring-boot|org\.springframework\.boot/.test(texto)) anotarFramework(ctx, 'spring-boot');
  }
}

function analizarGestores(ctx) {
  for (const [lock, gestor] of LOCKS) if (ctx.archivos.has(lock)) ctx.acc.gestores.add(gestor);
}

// golangci-lint declarado como herramienta del módulo (go.mod o tools.go); solo se lee, nunca se ejecuta nada.
function golangciEnGo(ctx) {
  return ['go.mod', 'tools.go'].some((a) => (
    ctx.archivos.has(a) && (leerCrudo(join(ctx.raiz, ctx.rel, a)) ?? '').includes('github.com/golangci/golangci-lint')
  ));
}

function analizarLinters(ctx) {
  const anotar = (nombre, config) => ctx.acc.linters.push({ nombre, config, donde: donde(ctx) });
  const archivos = [...ctx.archivos];
  for (const [nombre, prueba] of LINTERS) {
    const config = archivos.find(prueba);
    if (config) anotar(nombre, config);
    else if (nombre === 'ruff' && ctx.cache.get('pyproject.toml')?.ruff) anotar('ruff', 'pyproject.toml');
    else if (nombre === 'ruff' && ctx.herramientasPy?.has('ruff')) anotar('ruff', null);
    else if (nombre === 'golangci-lint' && golangciEnGo(ctx)) anotar('golangci-lint', null);
  }
  if (ctx.archivos.has('Cargo.toml')) anotar('clippy', null);
}

function analizarComandos(ctx) {
  const anotar = (origen, nombre, comando) => ctx.acc.comandos.push({ origen, donde: donde(ctx), nombre, comando });
  for (const [n, c] of ctx.cache.get('package.json')?.scripts ?? []) anotar('package.json', n, c);
  for (const n of manifiesto(ctx, 'Makefile', procesarMakefile) ?? []) anotar('Makefile', n, `make ${n}`);
  for (const archivo of ['justfile', 'Justfile', '.justfile']) {
    for (const n of manifiesto(ctx, archivo, procesarJustfile) ?? []) anotar(archivo, n, `just ${n}`);
  }
  for (const archivo of ['Taskfile.yml', 'Taskfile.yaml']) {
    for (const n of manifiesto(ctx, archivo, procesarTaskfile) ?? []) anotar(archivo, n, `task ${n}`);
  }
  for (const [n, c] of ctx.cache.get('pyproject.toml')?.scripts ?? []) anotar('pyproject.toml', n, c);
}

// Orden importa: los analizadores de manifiestos llenan la caché que leen linters y comandos.
const ANALIZADORES = [analizarJs, analizarPython, analizarOtros, analizarGestores, analizarLinters, analizarComandos];

// ---------- CI (solo en la raíz) ----------

function detectarCi(raiz, carpetas) {
  const ci = [];
  try {
    for (const e of listar(join(raiz, '.github', 'workflows'))) {
      if (e.isFile() && /\.ya?ml$/.test(e.name)) ci.push(`.github/workflows/${e.name}`);
    }
  } catch { /* sin workflows */ }
  const enRaiz = carpetas[0]?.archivos ?? new Set();
  for (const ruta of CI_FIJOS) {
    const [carpeta, archivo] = ruta.includes('/') ? ruta.split('/') : [null, ruta];
    if (carpeta === null ? enRaiz.has(archivo) : existeArchivo(join(raiz, carpeta), archivo)) ci.push(ruta);
  }
  return ci;
}

function existeArchivo(carpeta, nombre) {
  try {
    return listar(carpeta).some((e) => e.isFile() && e.name === nombre);
  } catch {
    return false;
  }
}

// ---------- estado del kit ----------

const nombreDeFrontmatter = (texto) => {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(texto);
  return m ? (/^name:\s*["']?([^"'\r\n]+?)["']?\s*$/m.exec(m[1])?.[1] ?? null) : null;
};

// Nombres de las carpetas (o de los .md) que trae el plugin en `sub`.
function delPlugin(sub, md) {
  try {
    return readdirSync(join(RAIZ_PLUGIN, sub), { withFileTypes: true })
      .filter((e) => (md ? e.isFile() && e.name.endsWith('.md') : e.isDirectory()))
      .map((e) => (md ? e.name.slice(0, -3) : e.name));
  } catch {
    return [];
  }
}

function detectarChoques(raiz) {
  const choques = [];
  for (const nombre of delPlugin('skills', false).sort(porCodigo)) {
    const ruta = `.claude/skills/${nombre}`;
    if (existsSync(join(raiz, ruta, 'SKILL.md'))) choques.push({ tipo: 'skill', nombre, ruta });
  }
  const roles = new Set(delPlugin('agents', true));
  let locales = [];
  try {
    locales = listar(join(raiz, '.claude', 'agents')).filter((e) => e.isFile() && e.name.endsWith('.md'));
  } catch { /* sin agentes locales */ }
  for (const e of locales) {
    const ruta = `.claude/agents/${e.name}`;
    const nombre = nombreDeFrontmatter(leerCrudo(join(raiz, ruta)) ?? '');
    if (nombre && roles.has(nombre)) choques.push({ tipo: 'agente', nombre, ruta });
  }
  return choques;
}

// Objetivos de `.claude/dojo/trinquete.json` y si cada uno (`linter@donde`) tiene entrada en el baseline.
// Un archivo ilegible o con forma rara va a noReconocido y cuenta como sin objetivos.
function detectarTrinquete(raiz, acc) {
  const CONFIG = '.claude/dojo/trinquete.json';
  const BASELINE = '.claude/dojo/trinquete-baseline.json';
  const leer = (rel) => {
    const texto = leerCrudo(join(raiz, rel));
    if (texto === null) return { ausente: true };
    try {
      return { valor: JSON.parse(texto) };
    } catch {
      acc.noReconocido.push({ ruta: rel, motivo: 'JSON inválido' });
      return { invalido: true };
    }
  };
  const config = leer(CONFIG);
  if (!config.valor) return { objetivos: [] };
  const lista = config.valor?.objetivos;
  const validos = Array.isArray(lista)
    && lista.every((o) => typeof o?.linter === 'string' && typeof o?.donde === 'string');
  if (!validos) {
    acc.noReconocido.push({ ruta: CONFIG, motivo: '`objetivos` no es una lista de {linter, donde}' });
    return { objetivos: [] };
  }
  const base = leer(BASELINE).valor?.linters;
  const claves = base && typeof base === 'object' ? base : {};
  return {
    objetivos: lista.map(({ linter, donde }) => ({
      linter, donde, baseline: Object.hasOwn(claves, `${linter}@${donde}`),
    })),
  };
}

function detectarKit(raiz, acc) {
  const copias = [];
  const trinquete = detectarTrinquete(raiz, acc);
  for (const { origen, destino } of FUENTES_COPIABLES) {
    const fuente = leerCrudo(join(RAIZ_PLUGIN, origen));
    if (fuente === null) continue; // fuente que aún no existe en el plugin
    const copia = leerCrudo(join(raiz, destino));
    // Sin objetivos, el trinquete no se ofrece: lo copia la skill al configurar una máquina.
    if (destino === 'scripts/trinquete.mjs' && copia === null && !trinquete.objetivos.length) continue;
    copias.push({ archivo: destino, version: copia === null ? null : leerMarca(copia), estado: estadoCopia(copia, fuente) });
  }
  const skill = join('.claude', 'skills', 'thermos', 'SKILL.md');
  const casa = process.env.DOJO_HOME || homedir();
  let thermos = 'falta';
  if (existsSync(join(raiz, skill))) thermos = 'proyecto';
  else if (existsSync(join(casa, skill))) thermos = 'global';
  return {
    adoptado: existsSync(join(raiz, '.claude', 'dojo')),
    copias,
    thermos,
    choques: detectarChoques(raiz),
    trinquete,
  };
}

// ---------- recomendaciones ----------

const REGLAS_POR_DEFECTO = join(RAIZ_PLUGIN, 'scripts', 'recomendaciones.json');

export const cargarReglas = () => JSON.parse(readFileSync(REGLAS_POR_DEFECTO, 'utf8'));

// Lenguajes que cubre alguna regla de máquina por lenguaje (`maquina:*` con `cuando.tipo == "lenguaje"`).
const cubiertos = (reglas) => new Set(
  reglas.filter((r) => r.id.startsWith('maquina:') && r.cuando.tipo === 'lenguaje').flatMap((r) => r.cuando.valores),
);

function cumple(cuando, d, reglas) {
  const tiene = (valores) => valores.some((v) => d.lenguajes.includes(v));
  const objetivos = d.kit?.trinquete?.objetivos ?? [];
  switch (cuando.tipo) {
    case 'siempre': return Object.entries(cuando.si ?? {}).every(([campo, v]) => d.kit?.[campo] === v);
    case 'lenguaje': return tiene(cuando.valores);
    case 'sin-maquina': {
      const c = cubiertos(reglas);
      return d.lenguajes.length === 0 || d.lenguajes.some((l) => !c.has(l));
    }
    case 'trinquete-sin-baseline': return objetivos.some((o) => !o.baseline);
    default: return false;
  }
}

// Pura: aplica las reglas (datos) a una detección y devuelve {id, motivo, fuente, accion, linter?, crear?}[]. `crear`
// ({ruta, contenido}) es el archivo que la acción sin linter pide crear (solo se escribe si se acepta). Una regla con `linter`
// se omite si el trinquete ya tiene un objetivo con ese linter (si le falta baseline, lo pide `trinquete:baseline`).
// `maquina:ninguna` lleva además `lenguajes`: los detectados que ninguna regla de máquina cubre.
export function evaluar(d, reglas) {
  const objetivos = d.kit?.trinquete?.objetivos ?? [];
  return reglas
    .filter((r) => cumple(r.cuando, d, reglas))
    .filter((r) => !(r.linter && objetivos.some((o) => o.linter === r.linter)))
    .map((r) => {
      const sinLinter = r.linter && r.accionSinLinter && !d.linters.some((l) => l.nombre === r.linter);
      const rec = { id: r.id, motivo: r.motivo, fuente: r.fuente, accion: sinLinter ? r.accionSinLinter : r.accion };
      if (r.linter) rec.linter = r.linter;
      if (sinLinter && r.crearSinLinter) rec.crear = r.crearSinLinter;
      if (r.cuando.tipo === 'sin-maquina') {
        const c = cubiertos(reglas);
        rec.lenguajes = d.lenguajes.filter((l) => !c.has(l));
      }
      return rec;
    });
}

// ---------- API ----------

export function detectar(ruta = '.') {
  const raiz = resolve(ruta);
  const acc = {
    lenguajes: new Set(), frameworks: [], gestores: new Set(), linters: [], comandos: [], noReconocido: [],
  };
  const carpetas = recorrer(raiz, acc);
  for (const { rel, archivos } of carpetas) {
    const ctx = { raiz, rel, archivos, acc, cache: new Map() };
    for (const analizar of ANALIZADORES) analizar(ctx);
  }
  const d = {
    version: 1,
    raiz,
    lenguajes: [...acc.lenguajes].sort(porCodigo),
    frameworks: acc.frameworks,
    gestores: [...acc.gestores].sort(porCodigo),
    linters: acc.linters,
    comandos: acc.comandos,
    ci: detectarCi(raiz, carpetas),
    kit: detectarKit(raiz, acc),
    recomendaciones: [],
    noReconocido: acc.noReconocido,
  };
  d.recomendaciones = evaluar(d, cargarReglas());
  return d;
}

// ---------- resumen con formato fijo ----------

const ETIQUETA = 12;
const largo = (t) => [...t].length;
const dondeDe = (x) => (x.donde && x.donde !== '.' ? ` (${x.donde})` : '');
const fuenteCorta = (url) => (url ? url.replace(/^https?:\/\/(www\.)?github\.com\//, '').replace(/\/$/, '') : '');

// Parte `items` en líneas de a lo sumo `ancho` columnas, juntándolos con ` · `; la sangría alinea las siguientes.
function columnas(etiqueta, items, ancho) {
  const sangria = ' '.repeat(ETIQUETA);
  const lineas = [];
  let actual = etiqueta.padEnd(ETIQUETA);
  let vacia = true;
  for (const it of items) {
    const trozo = vacia ? it : ` · ${it}`;
    if (!vacia && largo(actual) + largo(trozo) > ancho) {
      lineas.push(actual);
      actual = sangria + it;
    } else {
      actual += trozo;
    }
    vacia = false;
  }
  lineas.push(actual);
  return lineas;
}

// Parte un texto por palabras en líneas de a lo sumo `ancho` columnas; las siguientes llevan `sangria`.
function palabras(primera, texto, sangria, ancho) {
  const lineas = [];
  let actual = primera;
  let hayTexto = false;
  for (const p of texto.split(' ').filter(Boolean)) {
    const junto = hayTexto ? `${actual} ${p}` : actual + p;
    if (hayTexto && largo(junto) > ancho) {
      lineas.push(actual);
      actual = sangria + p;
    } else {
      actual = junto;
    }
    hayTexto = true;
  }
  lineas.push(actual);
  return lineas;
}

// Puro: el resumen que ve la persona, con aspecto fijo (sin ANSI). Qué se recomienda y sus nombres cortos vienen de
// `d.recomendaciones` y del campo `corto` de cada regla, que llegan en `reglas` (obligatoria: el CLI la carga de
// recomendaciones.json); aquí solo se dibuja.
export function resumen(d, { ancho = 72, reglas } = {}) {
  if (!Array.isArray(reglas)) throw new TypeError('resumen necesita `reglas` (ver cargarReglas)');
  const cortos = new Map(reglas.map((r) => [r.id, r.corto ?? {}]));
  const lineas = [];
  const izq = 'dojo-dev-kit · adopción';
  const der = `repo: ${basename(d.raiz)}`;
  lineas.push(izq + ' '.repeat(Math.max(2, ancho - largo(izq) - largo(der))) + der, '─'.repeat(ancho));

  const stack = [...d.lenguajes, ...d.frameworks.map((f) => `${f.nombre}${dondeDe(f)}`)];
  lineas.push(...columnas('Stack', stack.length ? stack : ['no reconocido'], ancho));

  // Dos campos comparten línea si caben; si no, cada uno en la suya.
  const par = (e1, t1, e2, t2) => {
    const izqTxt = `${e1.padEnd(ETIQUETA)}${t1}`;
    const unida = `${izqTxt.padEnd(ETIQUETA + 18)}  ${e2}  ${t2}`;
    return largo(izqTxt) <= ETIQUETA + 18 && largo(unida) <= ancho
      ? [unida]
      : [...columnas(e1, [t1], ancho), ...columnas(e2, [t2], ancho)];
  };
  const gestores = d.gestores.length ? d.gestores.join(' · ') : 'ninguno';
  const linters = d.linters.length ? d.linters.map((l) => `${l.nombre}${dondeDe(l)}`).join(' · ') : 'ninguno';
  const thermos = { proyecto: '● proyecto', global: '● global' }[d.kit.thermos] ?? '○ falta';
  lineas.push(...par('Gestores', gestores, 'Linters', linters));
  lineas.push(...par('Kit', d.kit.adoptado ? '● adoptado' : '○ sin adoptar', 'thermos', thermos));
  lineas.push('');

  const filas = [];
  for (const r of d.recomendaciones) {
    const c = cortos.get(r.id) ?? {};
    if (r.id === 'maquina:ninguna') {
      const langs = r.lenguajes?.length ? r.lenguajes : ['(ninguno)'];
      for (const l of langs) filas.push({ marca: '○', nombre: l, texto: c.resumen ?? 'sin máquina soportada', fuente: '' });
      continue;
    }
    const extra = Object.entries(c.conLinter ?? {}).filter(([n]) => d.linters.some((l) => l.nombre === n)).map(([, t]) => t);
    filas.push({
      marca: '●',
      nombre: c.nombre ?? r.id,
      texto: [c.resumen ?? r.motivo, ...extra].join(' · '),
      fuente: fuenteCorta(r.fuente),
    });
  }
  if (!filas.length) {
    lineas.push('Recomendado  nada pendiente');
  } else {
    lineas.push('Recomendado');
    const col = Math.max(...filas.map((f) => largo(f.nombre)));
    for (const f of filas) {
      const sangria = ' '.repeat(4 + col + 1);
      const partes = palabras(`  ${f.marca} ${f.nombre.padEnd(col)} `, f.texto, sangria, ancho);
      const ultima = partes[partes.length - 1];
      if (f.fuente && largo(ultima) + 2 + largo(f.fuente) <= ancho) {
        partes[partes.length - 1] = ultima + ' '.repeat(ancho - largo(ultima) - largo(f.fuente)) + f.fuente;
      } else if (f.fuente) {
        partes.push(' '.repeat(Math.max(0, ancho - largo(f.fuente))) + f.fuente);
      }
      lineas.push(...partes.map((l) => l.trimEnd()));
    }
  }
  lineas.push('');

  const pendientes = d.kit.copias.filter((c) => c.estado !== 'al-dia');
  const agentes = pendientes.filter((c) => c.archivo.startsWith('.claude/agents/thermo-'));
  const copiar = pendientes.filter((c) => !agentes.includes(c)).map((c) => c.archivo);
  if (agentes.length) copiar.push(`${agentes.length} revisores thermo`);
  lineas.push(...columnas('Se copiará', copiar.length ? copiar : ['nada'], ancho));
  const choques = d.kit.choques.map((c) => `${c.tipo} ${c.nombre} (${c.ruta})`);
  lineas.push(...columnas('Choques', choques.length ? choques : ['ninguno'], ancho));

  if (d.noReconocido.length) {
    lineas.push('', 'No reconocido');
    for (const n of d.noReconocido) lineas.push(...palabras('  ', `${n.ruta}: ${n.motivo}`, '    ', ancho));
  }
  return lineas.join('\n');
}

function esPrincipal() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (esPrincipal()) {
  const args = process.argv.slice(2);
  const desconocido = args.find((a) => a.startsWith('--') && a !== '--json' && a !== '--resumen');
  if (desconocido) {
    process.stderr.write(`argumento desconocido: ${desconocido}\nUso: node detectar.mjs [ruta] [--json | --resumen]\n`);
    process.exit(2);
  }
  const json = args.includes('--json');
  const ruta = args.find((a) => !a.startsWith('--')) ?? '.';
  const d = detectar(ruta);
  process.stdout.write(`${json ? JSON.stringify(d, null, 2) : resumen(d, { reglas: cargarReglas() })}\n`);
}
