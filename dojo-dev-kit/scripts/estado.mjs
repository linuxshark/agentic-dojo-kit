#!/usr/bin/env node
// dojo-dev-kit 0.3.0
// Único escritor de .claude/estado-paquete.json. Sin dependencias; escritura atómica.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODOS = ['plan', 'todo', 'diff', 'parcial'];

const ESTADOS_GATE = ['corriendo', 'verde', 'rojo'];

const ESTADOS_CAPA = ['corriendo', 'verde', 'roja', 'omitida'];

const ESTADOS_ANTI_SLOP = ['igual', 'bajó', 'subió'];

// SAFETY: validador de frontera del JSON de estado: typeof es el contrato que se comprueba aquí.
// oxlint-disable-next-line anti-slop/no-runtime-typeof
const esObjeto = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);

// SAFETY: ídem, frontera del JSON de estado.
// oxlint-disable-next-line anti-slop/no-runtime-typeof
const esTexto = (x) => typeof x === 'string' && x.length > 0;

// Flags sin valor en la línea de comandos: quedan como 'true'.
const BOOLEANOS = ['cierra-irreversible', 'aprobado'];

const esEntero = (x) => Number.isInteger(x) && x >= 0;

export function validar(obj) {
  if (!esObjeto(obj)) return ['el estado debe ser un objeto'];
  const e = [];

  if (obj.version !== 1) e.push('version debe ser 1');

  if (obj.plan !== undefined && !esTexto(obj.plan)) e.push('plan debe ser texto');

  if (obj.gate !== undefined) {
    const g = obj.gate;

    if (!esObjeto(g)) e.push('gate debe ser un objeto');
    else {
      if (!ESTADOS_GATE.includes(g.estado)) e.push(`gate.estado inválido: ${g.estado}`);

      if (!MODOS.includes(g.modo)) e.push(`gate.modo inválido: ${g.modo}`);

      if (g.plan !== undefined && !esTexto(g.plan)) e.push('gate.plan debe ser texto');

      if (!esTexto(g.inicio)) e.push('gate.inicio es obligatorio');

      if (g.fin !== undefined && !esTexto(g.fin)) e.push('gate.fin debe ser texto');

      if (g.huella !== undefined && !esTexto(g.huella)) e.push('gate.huella debe ser texto');

      if (!Array.isArray(g.capas)) e.push('gate.capas debe ser una lista');
      else
        g.capas.forEach((c, i) => {
          if (!esObjeto(c)) return e.push(`gate.capas[${i}] debe ser un objeto`);

          if (!esTexto(c.id)) e.push(`gate.capas[${i}].id es obligatorio`);

          if (!esTexto(c.nombre)) e.push(`gate.capas[${i}].nombre es obligatorio`);

          if (!ESTADOS_CAPA.includes(c.estado)) e.push(`gate.capas[${i}].estado inválido: ${c.estado}`);

          if (c.dominios !== undefined && !(Array.isArray(c.dominios) && c.dominios.every(esTexto)))
            e.push(`gate.capas[${i}].dominios debe ser lista de textos`);
        });
    }
  }

  if (obj.thermos !== undefined) {
    const t = obj.thermos;

    if (!esObjeto(t)) e.push('thermos debe ser un objeto');
    else {
      if (!esTexto(t.fin)) e.push('thermos.fin es obligatorio');

      if (t.huella !== undefined && !esTexto(t.huella)) e.push('thermos.huella debe ser texto');

      for (const k of ['criticos', 'importantes', 'menores'])
        if (!esEntero(t[k])) e.push(`thermos.${k} debe ser un entero >= 0`);
    }
  }

  if (obj.irreversibles !== undefined) {
    const i = obj.irreversibles;

    // SAFETY: ídem, frontera del JSON de estado.
    // oxlint-disable-next-line anti-slop/no-runtime-typeof
    if (!esObjeto(i) || typeof i.pendiente !== 'boolean') e.push('irreversibles.pendiente debe ser booleano');
    else if (i.motivo !== undefined && !esTexto(i.motivo)) e.push('irreversibles.motivo debe ser texto');
  }

  if (obj.antiSlop !== undefined) {
    if (!esObjeto(obj.antiSlop) || !ESTADOS_ANTI_SLOP.includes(obj.antiSlop.estado))
      e.push(`antiSlop.estado inválido (${ESTADOS_ANTI_SLOP.join('|')})`);
  }

  return e;
}

function requerido(args, clave) {
  const v = args[clave];

  // SAFETY: ídem, argumento crudo de la línea de comandos.
  // oxlint-disable-next-line anti-slop/no-runtime-typeof
  if (typeof v !== 'string' || v === '') throw new Error(`falta el argumento --${clave}`);

  return v;
}

function enumerado(args, clave, validos) {
  const v = requerido(args, clave);

  if (!validos.includes(v)) throw new Error(`--${clave} inválido: «${v}» (use ${validos.join('|')})`);

  return v;
}

function entero(args, clave) {
  const v = requerido(args, clave);

  if (!/^\d+$/.test(v)) throw new Error(`--${clave} debe ser un entero >= 0, recibí «${v}»`);

  return Number(v);
}

function gateEnCurso(estado, comando) {
  if (!estado?.gate) throw new Error(`${comando}: no hay un gate en curso (corra gate-inicio primero)`);

  return estado.gate;
}

export function aplicar(estado, comando, args, ahora) {
  const base = estado ? structuredClone(estado) : { version: 1 };

  switch (comando) {
    case 'gate-inicio': {
      const modo = enumerado(args, 'modo', MODOS);
      const plan = args.plan || undefined;
      // Un plan distinto del paquete en curso reinicia el archivo entero.
      const mismoPaquete = !plan || !base.plan || base.plan === plan;
      const sig = mismoPaquete ? base : { version: 1 };

      // Un thermos sin plan es de origen desconocido: no cuenta para este paquete.
      if (plan && !base.plan) delete sig.thermos;

      if (plan) sig.plan = plan;
      sig.gate = { estado: 'corriendo', modo, inicio: ahora, capas: [] };

      if (plan) sig.gate.plan = plan;
      const motivo = args['irreversible-motivo'];

      // Sin motivo nuevo, un irreversible del mismo paquete sigue como estaba (pendiente o aprobado).
      if (motivo) sig.irreversibles = { pendiente: true, motivo };
      else if (!(mismoPaquete && base.irreversibles)) sig.irreversibles = { pendiente: false };

      return sig;
    }

    case 'gate-capa': {
      const gate = gateEnCurso(base, comando);

      const capa = {
        id: requerido(args, 'id'),
        nombre: requerido(args, 'nombre'),
        estado: enumerado(args, 'estado', ESTADOS_CAPA),
      };

      if (args.dominios) capa.dominios = args.dominios.split(',').map((d) => d.trim()).filter(Boolean);
      const i = gate.capas.findIndex((c) => c.id === capa.id);

      if (i >= 0) gate.capas[i] = capa;
      else gate.capas.push(capa);

      return base;
    }

    case 'gate-fin': {
      const gate = gateEnCurso(base, comando);
      gate.estado = enumerado(args, 'estado', ['verde', 'rojo']);
      gate.fin = ahora;

      // Sin huella nueva no queda la vieja: una huella ajena al cierre engañaría al panel.
      if (args.huella) gate.huella = args.huella;
      else delete gate.huella;

      if (gate.estado === 'verde' && args['cierra-irreversible'] && base.irreversibles)
        base.irreversibles.pendiente = false;

      return base;
    }

    case 'thermos': {
      const plan = requerido(args, 'plan');

      const thermos = {
        fin: ahora,
        criticos: entero(args, 'criticos'),
        importantes: entero(args, 'importantes'),
        menores: entero(args, 'menores'),
      };

      if (args.huella) thermos.huella = args.huella;

      // Otro plan reinicia el archivo: queda solo el thermos nuevo.
      const sig = base.plan && base.plan !== plan ? { version: 1 } : base;
      sig.plan = plan;
      sig.thermos = thermos;

      return sig;
    }

    case 'irreversible': {
      const plan = requerido(args, 'plan');
      const motivo = args.motivo;
      const aprobado = args.aprobado === 'true';

      if (!motivo === !aprobado) throw new Error('irreversible exige --motivo <texto> o --aprobado, uno solo');

      // Otro plan reinicia el archivo, como thermos.
      const sig = base.plan && base.plan !== plan ? { version: 1 } : base;
      sig.plan = plan;

      if (motivo) sig.irreversibles = { pendiente: true, motivo };
      else sig.irreversibles = { ...sig.irreversibles, pendiente: false };

      return sig;
    }

    case 'anti-slop':
      base.antiSlop = { estado: enumerado(args, 'estado', ESTADOS_ANTI_SLOP) };

      return base;
    default:
      throw new Error(`comando desconocido: «${comando}»`);
  }
}

// Huella del árbol de trabajo: HEAD + diff + contenido de los no rastreados, sin ningún ledger.md
// (el ledger se escribe después del gate y no debe invalidarlo) ni el archivo de estado y sus temporales
// `<ruta>.tmp-*` (los escribe el propio panel). undefined si git falla.
export function huella(cwd, rutaEstado) {
  const git = (...a) => {
    const r = spawnSync('git', a, { cwd, maxBuffer: 1 << 30 });

    if (r.error || r.status !== 0) throw new Error(`git ${a[0]} falló`);

    return r.stdout;
  };

  try {
    const h = createHash('sha256');
    h.update(git('rev-parse', 'HEAD'));
    const estado = rutaEstado ? resolve(cwd, rutaEstado) : undefined;
    const relEstado = estado ? relative(cwd, estado).split('\\').join('/') : undefined;
    const excluirEstado = relEstado && !relEstado.startsWith('..') ? [`:(exclude,literal)${relEstado}`, `:(exclude,glob)${relEstado}.tmp-*`] : [];
    h.update(git('diff', 'HEAD', '--no-color', '--binary', '--', '.', ':(exclude)**/ledger.md', ...excluirEstado));

    const nuevos = git('ls-files', '-z', '--others', '--exclude-standard')
      .toString('utf8')
      .split('\0')
      .filter((f) => f && f.split('/').pop() !== 'ledger.md')
      .filter((f) => !estado || (resolve(cwd, f) !== estado && !resolve(cwd, f).startsWith(`${estado}.tmp-`)))
      .sort();

    for (const f of nuevos) {
      let contenido;

      try {
        contenido = createHash('sha256').update(readFileSync(resolve(cwd, f))).digest('hex');
      } catch {
        contenido = 'ilegible';
      }

      h.update(`\0${f}\0${contenido}`);
    }

    return h.digest('hex');
  } catch {
    return undefined;
  }
}

// `@docs/x/plan.md`, `./docs/x/plan.md` y la ruta absoluta son el mismo plan: relativa al cwd y con `/`.
export function normalizarPlan(ruta, cwd) {
  const sinArroba = ruta.startsWith('@') ? ruta.slice(1) : ruta;

  return relative(cwd, resolve(cwd, sinArroba)).split('\\').join('/');
}

export function leer(ruta) {
  if (!existsSync(ruta)) return null;
  let obj;

  try {
    obj = JSON.parse(readFileSync(ruta, 'utf8'));
  } catch (err) {
    throw new Error(`estado ilegible en ${ruta}: ${err.message}`);
  }

  const errores = validar(obj);

  if (errores.length) throw new Error(`estado inválido en ${ruta}: ${errores.join('; ')}`);

  return obj;
}

export function escribirAtomico(ruta, estado) {
  mkdirSync(dirname(ruta), { recursive: true });
  const tmp = `${ruta}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(estado, null, 2) + '\n');
  renameSync(tmp, ruta);
}

function parsearArgs(argv) {
  const args = {};

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];

    if (!a.startsWith('--')) throw new Error(`argumento inesperado: «${a}»`);

    if (BOOLEANOS.includes(a.slice(2))) {
      args[a.slice(2)] = 'true';
      continue;
    }

    const valor = argv[i + 1];

    if (valor === undefined || valor.startsWith('--')) throw new Error(`falta el valor de ${a}`);
    args[a.slice(2)] = valor;
    i++;
  }

  return args;
}

function main() {
  const [comando, ...resto] = process.argv.slice(2);

  if (!comando) throw new Error('uso: estado.mjs <comando> [--clave valor]…');
  const cwd = process.cwd();
  const rutaEstado = process.env.ESTADO_PAQUETE || '.claude/estado-paquete.json';

  if (comando === 'huella') {
    const h = huella(cwd, rutaEstado);

    if (!h) throw new Error('no hay huella: ¿es un repositorio git con al menos un commit?');
    process.stdout.write(`${h}\n`);

    return;
  }

  const args = parsearArgs(resto);

  if (args.plan && ['gate-inicio', 'thermos', 'irreversible'].includes(comando)) args.plan = normalizarPlan(args.plan, cwd);

  if (['gate-fin', 'thermos'].includes(comando)) args.huella = huella(cwd, rutaEstado);
  const ruta = rutaEstado;
  const sig = aplicar(leer(ruta), comando, args, new Date().toISOString());
  const errores = validar(sig);

  if (errores.length) throw new Error(`contrato inválido: ${errores.join('; ')}`);
  escribirAtomico(ruta, sig);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    main();
  } catch (err) {
    process.stderr.write(`estado: ${err.message}\n`);
    process.exit(1);
  }
}
