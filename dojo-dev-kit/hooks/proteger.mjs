#!/usr/bin/env node
// Hook PreToolUse (Bash): bloquea a los agentes comandos de publicación/despliegue.
// Es una red contra descuidos: formas indirectas (xargs, sh -c, alias) quedan fuera de alcance.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const LISTA_POR_DEFECTO = [
  'git commit', 'git push', 'git tag', 'gh pr create', 'gh pr merge', 'gh release',
  'npm publish', 'docker push', 'kubectl apply', 'terraform apply', 'gcloud run deploy',
  'firebase deploy', 'vercel --prod', 'fly deploy',
];

const esTextos = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** null = protección desactivada. */
export function listaEfectiva(config) {
  if (config?.desactivado) return null;
  const quitar = new Set(config?.quitar ?? []);
  const base = LISTA_POR_DEFECTO.filter((e) => !quitar.has(e));
  for (const e of config?.agregar ?? []) if (!quitar.has(e) && !base.includes(e)) base.push(e);
  return base;
}

/** Parte en segmentos (&& || ; | & salto de línea) y palabras, ignorando separadores entre comillas. */
export function segmentos(comando) {
  const segs = [];
  let palabras = [];
  let actual = '';
  let hay = false;
  let comilla = null;
  const cierraPalabra = () => { if (hay) palabras.push(actual); actual = ''; hay = false; };
  const cierraSegmento = () => { cierraPalabra(); if (palabras.length) segs.push(palabras); palabras = []; };
  for (let i = 0; i < comando.length; i++) {
    const c = comando[i];
    if (comilla) {
      if (c === comilla) comilla = null;
      else if (c === '\\' && comilla === '"' && i + 1 < comando.length) actual += comando[++i];
      else actual += c;
    } else if (c === '"' || c === "'") { comilla = c; hay = true; }
    else if (c === '\\' && i + 1 < comando.length) { actual += comando[++i]; hay = true; }
    else if (c === '&' || c === '|' || c === ';' || c === '\n') cierraSegmento();
    else if (/\s/.test(c)) cierraPalabra();
    else { actual += c; hay = true; }
  }
  cierraSegmento();
  return segs;
}

const ASIGNACION = /^[A-Za-z_][A-Za-z0-9_]*=/;

function coincide(palabras, entrada) {
  let p = palabras;
  while (p.length && ASIGNACION.test(p[0])) p = p.slice(1);
  const e = entrada.split(/\s+/).filter(Boolean);
  if (!p.length || !e.length || p[0] !== e[0]) return false;
  if (e[0] === 'git') {
    let i = 1;
    while (i < p.length && (p[i] === '-C' || p[i] === '-c')) i += 2;
    return e.slice(1).every((w, k) => p[i + k] === w);
  }
  if (e[0] === 'vercel') return e.slice(1).every((w) => p.includes(w));
  return e.every((w, i) => p[i] === w);
}

/** Devuelve la entrada de `lista` que coincide con algún segmento de `comando`, o null. */
export function bloqueado(comando, lista) {
  if (typeof comando !== 'string') return null;
  for (const seg of segmentos(comando)) {
    for (const entrada of lista) if (coincide(seg, entrada)) return entrada;
  }
  return null;
}

/** Raíz git de `cwd`, o `cwd` si no hay repo. */
export function raizProyecto(cwd) {
  const r = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' });
  return r.status === 0 && r.stdout.trim() ? r.stdout.trim() : resolve(cwd);
}

/** Lee `.claude/dojo/proteger.json`. Ausente → { config: null }; inválido → { config: null, aviso }. */
export function leerConfig(raiz) {
  const ruta = join(raiz, '.claude', 'dojo', 'proteger.json');
  if (!existsSync(ruta)) return { config: null };
  let c;
  try { c = JSON.parse(readFileSync(ruta, 'utf8')); }
  catch (e) { return { config: null, aviso: `proteger.json ilegible (${e.message}); se usa la lista por defecto` }; }
  const ok = c && typeof c === 'object' && !Array.isArray(c)
    && (c.desactivado === undefined || typeof c.desactivado === 'boolean')
    && (c.agregar === undefined || esTextos(c.agregar))
    && (c.quitar === undefined || esTextos(c.quitar));
  if (!ok) return { config: null, aviso: 'proteger.json inválido (esperado {desactivado?: boolean, agregar?: string[], quitar?: string[]}); se usa la lista por defecto' };
  return { config: c };
}

function main() {
  try {
    const entrada = JSON.parse(readFileSync(0, 'utf8'));
    const cwd = entrada.cwd || process.cwd();
    const raiz = raizProyecto(cwd);
    if (!existsSync(join(raiz, '.claude', 'dojo'))) return 0;
    const { config, aviso } = leerConfig(raiz);
    if (aviso) console.error(`dojo-dev-kit: aviso: ${aviso}`);
    const lista = listaEfectiva(config);
    if (!lista) return 0;
    const entradaBloqueada = bloqueado(entrada.tool_input?.command, lista);
    if (!entradaBloqueada) return 0;
    console.error(`dojo-dev-kit: «${entradaBloqueada}» está bloqueado para agentes en este proyecto. Lo corre la persona dueña.`);
    return 2;
  } catch (e) {
    console.error(`dojo-dev-kit: aviso: proteger.mjs falló (${e.message}); no se bloquea nada`);
    return 0;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exit(main());
