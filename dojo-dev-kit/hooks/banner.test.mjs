import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dibujo } from './banner.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(AQUI, 'banner.mjs');
const VERSION = JSON.parse(readFileSync(join(AQUI, '..', '.claude-plugin', 'plugin.json'), 'utf8')).version;

test('el dibujo lleva el nombre y la versión', () => {
  const d = dibujo('9.8.7');
  assert.match(d, /Linuxshark: Dojo-Dev-Kit/);
  assert.match(d, /v9\.8\.7/);
});

test('la caja cierra: arriba, medio y abajo miden lo mismo', () => {
  const lineas = dibujo('0.3.0').split('\n');
  const caja = lineas.filter((l) => /[┌│└]/.test(l));
  assert.equal(caja.length, 3);
  assert.equal(new Set(caja.map((l) => [...l].length)).size, 1);
});

test('sin versión conocida no rompe', () => {
  assert.match(dibujo(undefined), /v\?/);
});

test('como hook imprime un systemMessage con la versión del plugin', () => {
  const r = spawnSync(process.execPath, [SCRIPT], { input: '{}', encoding: 'utf8' });
  assert.equal(r.status, 0);
  const salida = JSON.parse(r.stdout);
  assert.match(salida.systemMessage, new RegExp(`v${VERSION.replaceAll('.', '\\.')}`));
});
