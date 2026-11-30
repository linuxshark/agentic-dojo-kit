#!/usr/bin/env node
// dojo-dev-kit 0.4.0
// Trinquete genérico: los linters de `.claude/dojo/trinquete.json` no pueden sumar diagnósticos nuevos.
//
// Cada diagnóstico se identifica por su huella: `linter@donde|regla|texto de la línea`, sin ruta ni número de
// línea. Mover o renombrar un archivo no cambia nada; un diagnóstico nuevo trae texto nuevo y falla; copiar una
// línea con deuda suma una huella repetida y también falla. Una baja (deuda pagada) solo avisa.
//
// Uso (desde la raíz del proyecto):
//   node scripts/trinquete.mjs               compara con .claude/dojo/trinquete-baseline.json
//   node scripts/trinquete.mjs --actualizar  reescribe el baseline; se niega si algo subió
// Salidas: 0 sin nuevas · 1 con nuevas (o --actualizar con subidas) · 2 si falta config, baseline o linter, o si
// su salida no se puede leer (nunca verde sin haber corrido).
import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONFIG = '.claude/dojo/trinquete.json';
const BASELINE = '.claude/dojo/trinquete-baseline.json';
const FALTA_BASELINE = 'falta el baseline: corre --actualizar';

function leerJSON(salida, linter) {
  try {
    return JSON.parse(salida);
  } catch {
    const inicio = salida.trim().slice(0, 120) || '(vacía)';
    throw new Error(`la salida de ${linter} no es JSON: ${inicio}`);
  }
}

const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// oxlint `--format=json`: { diagnostics: [{ code, severity, filename, labels: [{ span: { line } }] }], number_of_files }.
// Solo cuentan los errores: los warnings no hacen fallar a oxlint.
function normalizarOxlint(salida) {
  const r = leerJSON(salida, 'oxlint');
  if (!esObjeto(r) || !Array.isArray(r.diagnostics)) throw new Error('la salida de oxlint no trae `diagnostics`');
  if (r.number_of_files === 0) throw new Error('oxlint no revisó ningún archivo');
  return r.diagnostics
    .filter((d) => d.severity === 'error')
    .map((d) => ({ regla: String(d.code), archivo: d.filename, linea: d.labels?.[0]?.span?.line ?? null }));
}

// ruff `--output-format=json`: [{ code, filename, location: { row } }]; `code` es null en errores de sintaxis.
function normalizarRuff(salida) {
  const r = leerJSON(salida, 'ruff');
  if (!Array.isArray(r)) throw new Error('la salida de ruff no es una lista de diagnósticos');
  return r.map((d) => ({ regla: d.code ?? 'syntax-error', archivo: d.filename, linea: d.location?.row ?? null }));
}

// golangci-lint v1 y v2 en JSON: { Issues: [{ FromLinter, Pos: { Filename, Line } }] | null, Report }.
function normalizarGolangci(salida) {
  const r = leerJSON(salida, 'golangci-lint');
  if (!esObjeto(r) || !('Issues' in r)) throw new Error('la salida de golangci-lint no trae `Issues`');
  if (r.Issues !== null && !Array.isArray(r.Issues)) throw new Error('`Issues` de golangci-lint no es una lista');
  return (r.Issues ?? []).map((d) => ({ regla: d.FromLinter, archivo: d.Pos?.Filename, linea: d.Pos?.Line ?? null }));
}

export const ADAPTADORES = {
  oxlint: { args: () => ['--format=json', '.'], normalizar: normalizarOxlint },
  // ruff sin archivos Python imprime `[]` y sale 0; el aviso va a stderr.
  ruff: {
    args: () => ['check', '--output-format=json', '.'],
    normalizar: normalizarRuff,
    sinArchivos: (stderr) => /no python files found/i.test(stderr),
  },
  'golangci-lint': {
    // v2 imprime estadísticas en stdout tras el JSON salvo `--show-stats=false`.
    args: (version) =>
      version >= 2 ? ['run', '--output.json.path=stdout', '--show-stats=false'] : ['run', '--out-format=json'],
    normalizar: normalizarGolangci,
    sinArchivos: (stderr) => /no go files to analyze/i.test(stderr),
  },
};

export function huellas(diags, leerLinea, prefijo) {
  return diags.map((d) => {
    const texto = d.linea ? (leerLinea(d.archivo, d.linea) ?? '') : '';
    return `${prefijo}|${d.regla}|${texto.trim()}`;
  });
}

function contar(lista) {
  const m = new Map();
  for (const x of lista) m.set(x, (m.get(x) ?? 0) + 1);
  return m;
}

// Diferencia de multiconjuntos: cada repetición de más es una nueva; cada una de menos, una baja.
export function comparar(actuales, baseline) {
  const a = contar(actuales);
  const b = contar(baseline);
  const sobra = (x, y) => [...x].flatMap(([k, n]) => Array(Math.max(0, n - (y.get(k) ?? 0))).fill(k));
  return { nuevas: sobra(a, b).sort(), bajas: sobra(b, a).sort() };
}

function esEjecutable(ruta) {
  try {
    if (!statSync(ruta).isFile()) return false;
    accessSync(ruta, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function enPath(nombre, path) {
  for (const dir of (path ?? '').split(delimiter)) {
    if (dir && esEjecutable(join(dir, nombre))) return join(dir, nombre);
  }
  return null;
}

// De `donde` hacia arriba hasta `raiz` (incluida).
function subiendo(raiz, donde) {
  const tope = resolve(raiz);
  const dirs = [];
  let dir = resolve(tope, donde);
  for (;;) {
    dirs.push(dir);
    if (dir === tope || !dir.startsWith(tope + sep)) break;
    dir = dirname(dir);
  }
  return dirs;
}

// Primero local a `donde` (node_modules/.bin, .venv/bin, `uv run ruff` si hay uv.lock), luego el PATH.
// Nunca vía `pnpm <linter>`: devuelve stdout vacío con salida JSON.
export function resolverBinario(linter, donde, raiz, path = process.env.PATH) {
  for (const dir of subiendo(raiz, donde)) {
    for (const ruta of [join(dir, 'node_modules', '.bin', linter), join(dir, '.venv', 'bin', linter)]) {
      if (esEjecutable(ruta)) return { cmd: ruta, args: [] };
    }
    if (linter === 'ruff' && existsSync(join(dir, 'uv.lock'))) {
      const uv = enPath('uv', path);
      if (uv) return { cmd: uv, args: ['run', 'ruff'] };
    }
  }
  const global = enPath(linter, path);
  return global ? { cmd: global, args: [] } : null;
}

// --- CLI ---

class Fallo extends Error {
  constructor(mensaje, codigo = 2) {
    super(mensaje);
    this.codigo = codigo;
  }
}

function leerConfig(raiz) {
  const ruta = join(raiz, CONFIG);
  if (!existsSync(ruta)) throw new Fallo(`falta ${CONFIG}`);
  let config;
  try {
    config = JSON.parse(readFileSync(ruta, 'utf8'));
  } catch {
    throw new Fallo(`${CONFIG} no es JSON válido`);
  }
  const objetivos = config?.objetivos;
  if (!Array.isArray(objetivos) || objetivos.length === 0) throw new Fallo(`${CONFIG} no declara objetivos`);
  for (const o of objetivos) {
    if (!ADAPTADORES[o?.linter]) throw new Fallo(`linter no soportado en ${CONFIG}: ${o?.linter}`);
    if (typeof o.donde !== 'string' || !o.donde) throw new Fallo(`objetivo de ${o.linter} sin \`donde\``);
  }
  return objetivos;
}

function leerBaseline(raiz) {
  const ruta = join(raiz, BASELINE);
  if (!existsSync(ruta)) return null;
  let b;
  try {
    b = JSON.parse(readFileSync(ruta, 'utf8'));
  } catch {
    throw new Fallo(`${BASELINE} no es JSON válido`);
  }
  if (b?.version !== 1 || !esObjeto(b.linters)) throw new Fallo(`${BASELINE} no tiene la forma de la versión 1`);
  return b;
}

function correr(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw new Fallo(`no se pudo ejecutar ${cmd}: ${r.error.message}`);
  return r;
}

// Ruta para mostrar: las absolutas (ruff) relativas a la raíz; las relativas, al `donde` del objetivo.
const mostrar = (raiz, donde, archivo) =>
  isAbsolute(archivo) ? relative(raiz, archivo) : join(donde, archivo);

// Una lectura fallida no puede colapsar las huellas a `linter@donde|regla|`: sale 2.
function lectorDeLineas(raiz, donde, clave) {
  const dir = resolve(raiz, donde);
  const cache = new Map();
  return (archivo, linea) => {
    const ruta = resolve(dir, String(archivo));
    if (!cache.has(ruta)) {
      try {
        cache.set(ruta, readFileSync(ruta, 'utf8').split(/\r?\n/));
      } catch {
        cache.set(ruta, null);
      }
    }
    const lineas = cache.get(ruta);
    if (!lineas || !Number.isInteger(linea) || linea < 1 || linea > lineas.length) {
      throw new Fallo(`${clave}: no se pudo leer ${mostrar(raiz, donde, String(archivo))}:${linea}`);
    }
    return lineas[linea - 1];
  };
}

// Corre un objetivo y devuelve sus huellas, cada una con dónde se vio (para listar las nuevas).
function medir(raiz, { linter, donde }) {
  const clave = `${linter}@${donde}`;
  const dir = resolve(raiz, donde);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Fallo(`${clave}: no existe el directorio ${donde}`);
  const bin = resolverBinario(linter, donde, raiz);
  if (!bin) throw new Fallo(`${clave}: no se encontró ${linter} (local a ${donde} ni en el PATH)`);

  const v = correr(bin.cmd, [...bin.args, '--version'], dir);
  const version = (v.stdout || '').trim().split('\n')[0].trim();
  if (v.status !== 0 || !version) throw new Fallo(`${clave}: no se pudo leer la versión de ${linter}`);
  const mayor = Number(/v?(\d+)\.\d+/.exec(version)?.[1]);
  if (!Number.isInteger(mayor)) throw new Fallo(`${clave}: versión de ${linter} irreconocible: ${version}`);

  const adaptador = ADAPTADORES[linter];
  const r = correr(bin.cmd, [...bin.args, ...adaptador.args(mayor)], dir);
  if (adaptador.sinArchivos?.(r.stderr ?? '')) {
    throw new Fallo(`${clave}: ${linter} terminó sin archivos que revisar\n${(r.stderr ?? '').trim()}`);
  }
  let diags;
  try {
    diags = adaptador.normalizar(r.stdout ?? '');
  } catch (err) {
    throw new Fallo(`${clave}: ${err.message}${r.stderr ? `\n${r.stderr.trim()}` : ''}`);
  }
  const lista = huellas(diags, lectorDeLineas(raiz, donde, clave), clave);
  const sitios = new Map();
  lista.forEach((h, i) => {
    const d = diags[i];
    sitios.set(h, [...(sitios.get(h) ?? []), `${mostrar(raiz, donde, String(d.archivo ?? '?'))}:${d.linea ?? '?'}`]);
  });
  return { clave, version, huellas: lista, sitios };
}

function escribirBaseline(raiz, medidas) {
  const linters = {};
  for (const m of medidas) linters[m.clave] = { version: m.version, huellas: [...m.huellas].sort() };
  const ruta = join(raiz, BASELINE);
  const temporal = `${ruta}.${process.pid}.tmp`;
  writeFileSync(temporal, `${JSON.stringify({ version: 1, linters }, null, 2)}\n`);
  renameSync(temporal, ruta);
}

function main(raiz, actualizar) {
  const objetivos = leerConfig(raiz);
  const baseline = leerBaseline(raiz);
  if (!actualizar) {
    if (!baseline) throw new Fallo(FALTA_BASELINE);
    const sinEntrada = objetivos.map((o) => `${o.linter}@${o.donde}`).filter((k) => !baseline.linters[k]);
    if (sinEntrada.length) throw new Fallo(`${FALTA_BASELINE} (sin entrada: ${sinEntrada.join(', ')})`);
  }

  const medidas = objetivos.map((o) => medir(raiz, o));
  let subio = false;
  const avisos = [];
  for (const m of medidas) {
    const previo = baseline?.linters[m.clave];
    if (!previo) continue;
    const { nuevas, bajas } = comparar(m.huellas, previo.huellas ?? []);
    console.log(`${m.clave}: ${m.huellas.length} diagnósticos (baseline ${(previo.huellas ?? []).length})`);
    if (nuevas.length) {
      subio = true;
      console.log(`❌ ${m.clave}: ${nuevas.length} nuevas (huella — dónde se vio):`);
      for (const h of new Set(nuevas)) console.log(`   ${h} — ${(m.sitios.get(h) ?? []).join(', ')}`);
    }
    if (bajas.length) avisos.push(`ℹ️  ${m.clave}: bajaron ${bajas.length} huellas. Fíjalas con --actualizar.`);
    if (previo.version !== m.version) {
      avisos.push(`ℹ️  ${m.clave}: el baseline se generó con «${previo.version}» y ahora corre «${m.version}».`);
    }
  }

  if (subio) {
    console.log('Arréglalas en el cambio: el baseline nunca sube.');
    if (actualizar) console.log('--actualizar se niega mientras haya nuevas.');
    return 1;
  }
  if (actualizar) {
    escribirBaseline(raiz, medidas);
    console.log(`✅ Baseline actualizado: ${BASELINE}`);
    return 0;
  }
  for (const a of avisos) console.log(a);
  console.log('✅ Sin diagnósticos nuevos.');
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const args = process.argv.slice(2);
    const otros = args.filter((a) => a !== '--actualizar');
    if (otros.length) throw new Fallo(`argumento desconocido: ${otros.join(' ')} (uso: trinquete.mjs [--actualizar])`);
    process.exitCode = main(process.cwd(), args.includes('--actualizar'));
  } catch (err) {
    process.stderr.write(`trinquete: ${err.message}\n`);
    process.exitCode = err instanceof Fallo ? err.codigo : 2;
  }
}
