// Banner del kit: se muestra al invocar /dojo-dev-kit:adoptar o /dojo-dev-kit:implementa-paquete
// (hook UserPromptExpansion de hooks.json). Imprime `{"systemMessage": …}`; nunca falla el prompt.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const ANCHO = 40;

const LETRAS = [
  '      ██████╗  ██████╗      ██╗ ██████╗',
  '      ██╔══██╗██╔═══██╗     ██║██╔═══██╗',
  '      ██║  ██║██║   ██║     ██║██║   ██║',
  '      ██║  ██║██║   ██║██   ██║██║   ██║',
  '      ██████╔╝╚██████╔╝╚█████╔╝╚██████╔╝',
  '      ╚═════╝  ╚═════╝  ╚════╝  ╚═════╝',
];

function centrado(texto, ancho) {
  const izq = Math.floor((ancho - texto.length) / 2);
  return ' '.repeat(izq) + texto + ' '.repeat(ancho - texto.length - izq);
}

export function dibujo(version) {
  const v = ` v${version ?? '?'} `;
  return [
    '',
    ...LETRAS,
    '  ────────  D · E · V  ·  K · I · T  ───────',
    `  ┌${'─'.repeat(ANCHO)}┐`,
    `  │${centrado('Linuxshark: Dojo-Dev-Kit', ANCHO)}│`,
    `  └${v.padStart(ANCHO - 3, '─')}───┘`,
    '',
  ].join('\n');
}

function versionPlugin() {
  try {
    return JSON.parse(readFileSync(join(RAIZ, '.claude-plugin', 'plugin.json'), 'utf8')).version;
  } catch {
    return undefined;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.stdout.write(JSON.stringify({ systemMessage: dibujo(versionPlugin()) }));
}
