// Copias con versión: marca `dojo-dev-kit <versión>` en los archivos que se copian a un proyecto adoptado.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

const MARCA_JS = /^\/\/ dojo-dev-kit (\d+\.\d+\.\d+)\s*$/;
const MARCA_MD = /^<!-- dojo-dev-kit (\d+\.\d+\.\d+) -->\s*$/;

const sinCR = (l) => l.replace(/\r$/, '');

// Posición donde debe vivir la marca de cada tipo: tras el shebang (js) o tras el cierre del frontmatter (md).
function posicion(lineas, tipo) {
  if (tipo === 'js') return lineas[0]?.startsWith('#!') ? 1 : 0;
  if (sinCR(lineas[0] ?? '') !== '---') return 0;
  const cierre = lineas.findIndex((l, i) => i > 0 && sinCR(l) === '---');
  return cierre === -1 ? 0 : cierre + 1;
}

const TIPOS = [['js', MARCA_JS], ['md', MARCA_MD]];

function buscar(lineas) {
  for (const [tipo, re] of TIPOS) {
    const i = posicion(lineas, tipo);
    const m = lineas[i] !== undefined ? re.exec(lineas[i]) : null;
    if (m) return { i, version: m[1] };
  }
  return null;
}

export function leerMarca(texto) {
  return buscar(texto.split('\n'))?.version ?? null;
}

export function sinMarca(texto) {
  const lineas = texto.split('\n');
  const hallada = buscar(lineas);
  if (hallada) lineas.splice(hallada.i, 1);
  return lineas.join('\n');
}

export function conMarca(texto, version, tipo) {
  const cr = texto.includes('\r\n') ? '\r' : '';
  const lineas = sinMarca(texto).split('\n');
  const linea = (tipo === 'md' ? `<!-- dojo-dev-kit ${version} -->` : `// dojo-dev-kit ${version}`) + cr;
  lineas.splice(posicion(lineas, tipo), 0, linea);
  return lineas.join('\n');
}

export function estadoCopia(copia, fuente) {
  if (copia === null) return 'falta';
  if (sinMarca(copia) === sinMarca(fuente)) return 'al-dia';
  return leerMarca(copia) === null ? 'sin-version' : 'vieja';
}

export function versionPlugin() {
  return JSON.parse(readFileSync(join(RAIZ, '.claude-plugin', 'plugin.json'), 'utf8')).version;
}

export const FUENTES_COPIABLES = [
  { origen: 'scripts/estado.mjs', destino: 'scripts/estado.mjs', tipo: 'js' },
  { origen: 'scripts/trinquete.mjs', destino: 'scripts/trinquete.mjs', tipo: 'js' },
  ...readdirSync(join(RAIZ, 'extras', 'thermos'))
    .filter((f) => f.endsWith('.md') && f !== 'README.md')
    .sort()
    .map((f) => ({ origen: `extras/thermos/${f}`, destino: `.claude/agents/${f}`, tipo: 'md' })),
];
