// Instala thermos desde su fuente original (sin redistribuirlo) dentro de un proyecto.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RAIZ, estadoCopia } from './copias.mjs';

export const FUENTE_POR_DEFECTO = 'https://github.com/cursor/plugins';
export const RUTAS_THERMOS = [
  'thermos/skills/thermos',
  'thermos/skills/thermo-nuclear-review',
  'cursor-team-kit/skills/thermo-nuclear-code-quality-review',
];
const LINEA_GITIGNORE = '.claude/skills/thermo*';

function git(args, opciones = {}) {
  return spawnSync('git', args, { encoding: 'utf8', ...opciones });
}

// Clon superficial y disperso. Con una ruta local git ignora --filter (avisa); si aun así falla, reintenta sin él.
function clonar(fuente, tmp) {
  let r = git(['clone', '--depth', '1', '--filter=blob:none', '--sparse', '--', fuente, tmp]);
  if (r.status !== 0) {
    rmSync(tmp, { recursive: true, force: true });
    r = git(['clone', '--depth', '1', '--sparse', '--', fuente, tmp]);
  }
  if (r.status !== 0) throw new Error(`no se pudo clonar ${fuente}: ${r.stderr.trim()}`);
  r = git(['-C', tmp, 'sparse-checkout', 'set', '--', ...RUTAS_THERMOS]);
  if (r.status !== 0) throw new Error(`sparse-checkout falló: ${r.stderr.trim()}`);
}

export function instalar(raiz, fuente = FUENTE_POR_DEFECTO) {
  const copiadas = [];
  const avisos = [];
  const base = mkdtempSync(join(tmpdir(), 'thermos-'));
  const tmp = join(base, 'repo');
  try {
    clonar(fuente, tmp);
    const faltan = RUTAS_THERMOS.filter((r) => !existsSync(join(tmp, r)));
    if (faltan.length) throw new Error(`faltan en la fuente: ${faltan.join(', ')}`);

    for (const r of RUTAS_THERMOS) {
      const destino = join(raiz, '.claude', 'skills', basename(r));
      mkdirSync(join(raiz, '.claude', 'skills'), { recursive: true });
      cpSync(join(tmp, r), destino, { recursive: true });
      copiadas.push(destino);
    }

    const dirRevisores = join(RAIZ, 'extras', 'thermos');
    for (const f of readdirSync(dirRevisores).filter((f) => f.endsWith('.md') && f !== 'README.md').sort()) {
      const origen = readFileSync(join(dirRevisores, f), 'utf8');
      const destino = join(raiz, '.claude', 'agents', f);
      const actual = existsSync(destino) ? readFileSync(destino, 'utf8') : null;
      const estado = estadoCopia(actual, origen);
      if (estado === 'falta' || estado === 'al-dia') {
        mkdirSync(join(raiz, '.claude', 'agents'), { recursive: true });
        writeFileSync(destino, origen);
        copiadas.push(destino);
      } else {
        avisos.push(`${destino} ya existe y es distinto: no se sobrescribe`);
      }
    }

    const gi = join(raiz, '.gitignore');
    const texto = existsSync(gi) ? readFileSync(gi, 'utf8') : '';
    if (!texto.split('\n').some((l) => l.trim() === LINEA_GITIGNORE)) {
      writeFileSync(gi, texto + (texto === '' || texto.endsWith('\n') ? '' : '\n') + LINEA_GITIGNORE + '\n');
    }
    return { copiadas, avisos };
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

// Argumentos: <raiz> [--fuente <url-o-ruta>]. Cualquier otro flag (incluido `--fuente=url`) es un error.
export function parsearArgs(args) {
  let raiz = null;
  let fuente = FUENTE_POR_DEFECTO;
  for (let j = 0; j < args.length; j++) {
    const a = args[j];
    if (a === '--fuente') {
      if (j + 1 >= args.length) return { error: 'falta el valor de --fuente' };
      fuente = args[++j];
    } else if (a.startsWith('-')) {
      return { error: `argumento desconocido: ${a}` };
    } else if (raiz === null) {
      raiz = a;
    } else {
      return { error: `argumento de más: ${a}` };
    }
  }
  if (raiz === null) return { error: 'falta la raíz del proyecto' };
  return { raiz, fuente };
}

function esPrincipal() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (esPrincipal()) {
  const p = parsearArgs(process.argv.slice(2));
  if (p.error) {
    console.error(`${p.error}\nuso: node instalar-thermos.mjs <raiz-proyecto> [--fuente <url-o-ruta>]`);
    process.exit(2);
  }
  const { raiz, fuente } = p;
  try {
    const { copiadas, avisos } = instalar(raiz, fuente);
    console.log(`thermos instalado desde ${fuente}: ${copiadas.length} elementos copiados`);
    for (const c of copiadas) console.log(`  + ${c}`);
    for (const a of avisos) console.log(`  aviso: ${a}`);
  } catch (e) {
    console.error(`error: ${e.message}`);
    process.exit(1);
  }
}
