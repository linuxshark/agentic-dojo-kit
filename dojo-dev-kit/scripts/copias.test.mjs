import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  leerMarca, sinMarca, conMarca, estadoCopia, versionPlugin, FUENTES_COPIABLES, RAIZ,
} from './copias.mjs';

test('leerMarca encuentra la marca en js (con shebang) y en md', () => {
  assert.equal(leerMarca('#!/usr/bin/env node\n// dojo-dev-kit 0.3.0\nx'), '0.3.0');
  assert.equal(leerMarca('// dojo-dev-kit 1.2.3\nx'), '1.2.3');
  assert.equal(leerMarca('---\nname: a\n---\n<!-- dojo-dev-kit 0.3.0 -->\n'), '0.3.0');
  assert.equal(leerMarca('sin marca\n'), null);
});

test('sinMarca quita solo la línea de marca', () => {
  assert.equal(sinMarca('#!/usr/bin/env node\n// dojo-dev-kit 0.3.0\nx\n'), '#!/usr/bin/env node\nx\n');
  assert.equal(sinMarca('x\n'), 'x\n');
});

test('conMarca no duplica y respeta shebang y frontmatter', () => {
  const js = '#!/usr/bin/env node\nx\n';
  const a = conMarca(js, '0.3.0', 'js');
  assert.equal(a, '#!/usr/bin/env node\n// dojo-dev-kit 0.3.0\nx\n');
  assert.equal(conMarca(a, '0.4.0', 'js'), '#!/usr/bin/env node\n// dojo-dev-kit 0.4.0\nx\n');
  assert.equal(conMarca('x\n', '0.3.0', 'js'), '// dojo-dev-kit 0.3.0\nx\n');
  const md = '---\nname: a\n---\ncuerpo\n';
  const b = conMarca(md, '0.3.0', 'md');
  assert.equal(b, '---\nname: a\n---\n<!-- dojo-dev-kit 0.3.0 -->\ncuerpo\n');
  assert.equal(conMarca(b, '0.3.0', 'md'), b);
});

test('estadoCopia cubre los cuatro casos', () => {
  const fuente = conMarca('x\n', '0.3.0', 'js');
  assert.equal(estadoCopia(null, fuente), 'falta');
  assert.equal(estadoCopia(fuente, fuente), 'al-dia');
  assert.equal(estadoCopia(conMarca('x\n', '0.2.0', 'js'), fuente), 'al-dia');
  assert.equal(estadoCopia('x\n', fuente), 'al-dia');
  assert.equal(estadoCopia('y\n', fuente), 'sin-version');
  assert.equal(estadoCopia(conMarca('y\n', '0.2.0', 'js'), fuente), 'vieja');
});

test('coherencia: cada fuente existente lleva la marca de la versión del plugin', () => {
  const v = versionPlugin();
  assert.match(v, /^\d+\.\d+\.\d+$/);
  const hay = FUENTES_COPIABLES.filter((f) => existsSync(join(RAIZ, f.origen)));
  assert.ok(hay.length >= 3);
  for (const f of hay) {
    assert.equal(leerMarca(readFileSync(join(RAIZ, f.origen), 'utf8')), v, f.origen);
  }
});

test('conMarca respeta CRLF en md y js', () => {
  const md = '---\r\nname: a\r\n---\r\ncuerpo\r\n';
  const b = conMarca(md, '0.3.0', 'md');
  assert.equal(b, '---\r\nname: a\r\n---\r\n<!-- dojo-dev-kit 0.3.0 -->\r\ncuerpo\r\n');
  assert.equal(conMarca(b, '0.4.0', 'md'), b.replace('0.3.0', '0.4.0'));
  assert.equal(leerMarca(b), '0.3.0');
  assert.equal(sinMarca(b), md);
  const js = conMarca('#!/usr/bin/env node\r\nx\r\n', '0.3.0', 'js');
  assert.equal(js, '#!/usr/bin/env node\r\n// dojo-dev-kit 0.3.0\r\nx\r\n');
});

test('la marca solo cuenta en su posición', () => {
  assert.equal(leerMarca('x\n// dojo-dev-kit 0.3.0\n'), null);
  assert.equal(leerMarca('#!/usr/bin/env node\ny\n// dojo-dev-kit 0.3.0\n'), null);
  assert.equal(leerMarca('---\na: 1\n---\ncuerpo\n<!-- dojo-dev-kit 0.3.0 -->\n'), null);
  assert.equal(sinMarca('x\n// dojo-dev-kit 0.3.0\n'), 'x\n// dojo-dev-kit 0.3.0\n');
});

test('cada forma de marca solo vale en su tipo de archivo', () => {
  assert.equal(leerMarca('// dojo-dev-kit 0.3.0 -->\nx'), null);
  assert.equal(leerMarca('<!-- dojo-dev-kit 0.3.0\nx'), null);
  assert.equal(leerMarca('<!-- dojo-dev-kit 0.3.0 -->\nx'), '0.3.0');
});
