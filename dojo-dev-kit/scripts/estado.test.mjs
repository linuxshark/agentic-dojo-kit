import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validar, aplicar, leer, escribirAtomico, huella, normalizarPlan } from './estado.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'estado.mjs');
const AHORA = '2026-11-28T12:00:00.000Z';

const completo = () => ({
  version: 1,
  plan: 'docs/a/plan.md',
  gate: {
    estado: 'verde', modo: 'plan', plan: 'docs/a/plan.md', inicio: '2026-11-28T11:00:00.000Z',
    fin: '2026-11-28T11:30:00.000Z',
    capas: [{ id: 'unit', nombre: 'Unit', estado: 'verde', dominios: ['cuenta'] }],
  },
  thermos: { fin: '2026-11-28T11:45:00.000Z', criticos: 0, importantes: 1, menores: 2 },
  irreversibles: { pendiente: true, motivo: 'migración 0011' },
  antiSlop: { estado: 'igual' },
});

test('validar acepta un estado completo', () => {
  assert.deepEqual(validar(completo()), []);
});

test('validar rechaza version 2, modo inválido y criticos negativos', () => {
  const a = completo(); a.version = 2;
  assert.ok(validar(a).length > 0);
  const b = completo(); b.gate.modo = 'x';
  assert.ok(validar(b).some((e) => e.includes('modo')));
  const c = completo(); c.thermos.criticos = -1;
  assert.ok(validar(c).some((e) => e.includes('criticos')));
});

test('validar rechaza lo que no es objeto', () => {
  assert.ok(validar(null).length > 0);
  assert.ok(validar([]).length > 0);
});

test('gate-inicio con otro plan reinicia: sin thermos ni antiSlop', () => {
  const r = aplicar(completo(), 'gate-inicio', { modo: 'plan', plan: 'docs/b/plan.md' }, AHORA);
  assert.equal(r.plan, 'docs/b/plan.md');
  assert.equal(r.thermos, undefined);
  assert.equal(r.antiSlop, undefined);
  assert.equal(r.gate.estado, 'corriendo');
  assert.deepEqual(r.gate.capas, []);
  assert.equal(r.gate.inicio, AHORA);
  assert.equal(r.gate.fin, undefined);
});

test('gate-inicio con el mismo plan conserva thermos y antiSlop', () => {
  const r = aplicar(completo(), 'gate-inicio', { modo: 'plan', plan: 'docs/a/plan.md' }, AHORA);
  assert.deepEqual(r.thermos, completo().thermos);
  assert.deepEqual(r.antiSlop, { estado: 'igual' });
  assert.deepEqual(r.gate.capas, []);
});

test('gate-inicio sin estado previo crea uno válido', () => {
  const r = aplicar(null, 'gate-inicio', { modo: 'diff' }, AHORA);
  assert.deepEqual(validar(r), []);
  assert.equal(r.gate.modo, 'diff');
});

test('gate-inicio fija irreversibles según el flag', () => {
  const con = aplicar(null, 'gate-inicio', { modo: 'todo', 'irreversible-motivo': 'migración 0011' }, AHORA);
  assert.deepEqual(con.irreversibles, { pendiente: true, motivo: 'migración 0011' });
  const sin = aplicar(null, 'gate-inicio', { modo: 'todo' }, AHORA);
  assert.deepEqual(sin.irreversibles, { pendiente: false });
});

test('gate-capa con el mismo id reemplaza, no duplica', () => {
  let e = aplicar(null, 'gate-inicio', { modo: 'plan', plan: 'p.md' }, AHORA);
  e = aplicar(e, 'gate-capa', { id: 'unit', nombre: 'Unit', estado: 'corriendo' }, AHORA);
  e = aplicar(e, 'gate-capa', { id: 'unit', nombre: 'Unit', estado: 'verde', dominios: 'a,b' }, AHORA);
  assert.equal(e.gate.capas.length, 1);
  assert.equal(e.gate.capas[0].estado, 'verde');
  assert.deepEqual(e.gate.capas[0].dominios, ['a', 'b']);
});

test('gate-capa sin gate en curso lanza', () => {
  assert.throws(() => aplicar(null, 'gate-capa', { id: 'u', nombre: 'U', estado: 'verde' }, AHORA), /gate/);
});

test('gate-fin verde fija fin = ahora', () => {
  let e = aplicar(null, 'gate-inicio', { modo: 'plan', plan: 'p.md' }, AHORA);
  e = aplicar(e, 'gate-fin', { estado: 'verde' }, '2026-11-28T13:00:00.000Z');
  assert.equal(e.gate.estado, 'verde');
  assert.equal(e.gate.fin, '2026-11-28T13:00:00.000Z');
});

test('thermos con valor no numérico lanza y menciona criticos', () => {
  assert.throws(
    () => aplicar(null, 'thermos', { plan: 'a', criticos: 'dos', importantes: '0', menores: '0' }, AHORA),
    /criticos/,
  );
});

test('thermos válido guarda conteos y fin', () => {
  const e = aplicar(null, 'thermos', { plan: 'a', criticos: '0', importantes: '1', menores: '3' }, AHORA);
  assert.equal(e.plan, 'a');
  assert.deepEqual(e.thermos, { fin: AHORA, criticos: 0, importantes: 1, menores: 3 });
});

test('thermos sin --plan lanza y menciona --plan', () => {
  assert.throws(() => aplicar(null, 'thermos', { criticos: '0', importantes: '0', menores: '0' }, AHORA), /--plan/);
});

test('thermos con otro plan reinicia el archivo y deja solo el thermos nuevo', () => {
  const r = aplicar(completo(), 'thermos', { plan: 'b', criticos: '1', importantes: '0', menores: '0' }, AHORA);
  assert.equal(r.plan, 'b');
  assert.deepEqual(r.thermos, { fin: AHORA, criticos: 1, importantes: 0, menores: 0 });
  assert.equal(r.gate, undefined);
  assert.equal(r.antiSlop, undefined);
  assert.equal(r.irreversibles, undefined);
});

test('thermos --plan a y luego gate-inicio --plan a conserva el thermos', () => {
  const t = aplicar(null, 'thermos', { plan: 'a', criticos: '0', importantes: '0', menores: '0' }, AHORA);
  const r = aplicar(t, 'gate-inicio', { modo: 'plan', plan: 'a' }, AHORA);
  assert.deepEqual(r.thermos, t.thermos);
});

test('archivo sin plan con thermos: gate-inicio --plan a lo descarta', () => {
  const sinPlan = { version: 1, thermos: { fin: AHORA, criticos: 0, importantes: 0, menores: 0 } };
  const r = aplicar(sinPlan, 'gate-inicio', { modo: 'plan', plan: 'a' }, AHORA);
  assert.equal(r.thermos, undefined);
  assert.equal(r.plan, 'a');
});

test('CLI thermos sin --plan sale 1', () => {
  const dir = mkdtempSync(join(tmpdir(), 'estado-'));
  const ruta = join(dir, 'e.json');
  const r = cli(ruta, 'thermos', '--criticos', '0', '--importantes', '0', '--menores', '0');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--plan/);
  assert.equal(existsSync(ruta), false);
});

test('anti-slop valida el estado', () => {
  assert.deepEqual(aplicar(null, 'anti-slop', { estado: 'bajó' }, AHORA).antiSlop, { estado: 'bajó' });
  assert.throws(() => aplicar(null, 'anti-slop', { estado: 'otro' }, AHORA), /estado/);
});

test('comando desconocido lanza', () => {
  assert.throws(() => aplicar(null, 'zzz', {}, AHORA), /comando/i);
});

test('leer: null si no existe, lanza si es ilegible; escribirAtomico crea el directorio', () => {
  const dir = mkdtempSync(join(tmpdir(), 'estado-'));
  const ruta = join(dir, '.claude', 'estado-paquete.json');
  assert.equal(leer(ruta), null);
  escribirAtomico(ruta, completo());
  assert.deepEqual(leer(ruta), completo());
  writeFileSync(ruta, '{ a medio escr');
  assert.throws(() => leer(ruta));
});

const cli = (ruta, ...args) =>
  spawnSync(process.execPath, [SCRIPT, ...args], { env: { ...process.env, ESTADO_PAQUETE: ruta }, encoding: 'utf8' });

test('CLI thermos escribe el archivo y sale 0', () => {
  const dir = mkdtempSync(join(tmpdir(), 'estado-'));
  const ruta = join(dir, 'e.json');
  const r = cli(ruta, 'thermos', '--plan', 'a', '--criticos', '0', '--importantes', '1', '--menores', '3');
  assert.equal(r.status, 0, r.stderr);
  const e = JSON.parse(readFileSync(ruta, 'utf8'));
  assert.equal(e.version, 1);
  assert.equal(e.thermos.menores, 3);
});

test('CLI gate-fin con estado inválido sale 1 y deja el archivo igual', () => {
  const dir = mkdtempSync(join(tmpdir(), 'estado-'));
  const ruta = join(dir, 'e.json');
  assert.equal(cli(ruta, 'gate-inicio', '--modo', 'plan', '--plan', 'p.md').status, 0);
  const antes = readFileSync(ruta, 'utf8');
  const r = cli(ruta, 'gate-fin', '--estado', 'azul');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /estado/);
  assert.equal(readFileSync(ruta, 'utf8'), antes);
});

test('CLI sin dejar temporales tras escribir', () => {
  const dir = mkdtempSync(join(tmpdir(), 'estado-'));
  const ruta = join(dir, 'e.json');
  cli(ruta, 'anti-slop', '--estado', 'igual');
  assert.ok(existsSync(ruta));
  const r = spawnSync('ls', [dir], { encoding: 'utf8' });
  assert.equal(r.stdout.trim(), 'e.json');
});

const git = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8' });

const repo = () => {
  const dir = mkdtempSync(join(tmpdir(), 'estado-git-'));
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 't@t.t');
  git(dir, 'config', 'user.name', 't');
  writeFileSync(join(dir, 'a.txt'), 'uno\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', 'base');

  return dir;
};

test('huella: estable, y cambia con un diff, con un archivo nuevo y con el contenido de un no rastreado', () => {
  const dir = repo();
  const base = huella(dir);
  assert.match(base, /^[0-9a-f]{64}$/);
  assert.equal(huella(dir), base);
  writeFileSync(join(dir, 'a.txt'), 'dos\n');
  const conDiff = huella(dir);
  assert.notEqual(conDiff, base);
  writeFileSync(join(dir, 'nuevo.txt'), 'x');
  const conNuevo = huella(dir);
  assert.notEqual(conNuevo, conDiff);
  writeFileSync(join(dir, 'nuevo.txt'), 'y');
  assert.notEqual(huella(dir), conNuevo);
});

test('huella: ignora cualquier ledger.md, rastreado o no', () => {
  const dir = repo();
  mkdirSync(join(dir, 'docs', 'p'), { recursive: true });
  writeFileSync(join(dir, 'docs', 'p', 'ledger.md'), 'a');
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', 'ledger');
  const base = huella(dir);
  writeFileSync(join(dir, 'docs', 'p', 'ledger.md'), 'cambiado');
  writeFileSync(join(dir, 'ledger.md'), 'nuevo');
  assert.equal(huella(dir), base);
});

test('huella: fuera de un repo git devuelve undefined', () => {
  assert.equal(huella(mkdtempSync(join(tmpdir(), 'estado-nogit-'))), undefined);
});

test('CLI huella imprime la huella y sale 0; sale 1 sin git', () => {
  const dir = repo();
  const ok = spawnSync(process.execPath, [SCRIPT, 'huella'], { cwd: dir, encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout.trim(), huella(dir));
  const vacio = mkdtempSync(join(tmpdir(), 'estado-nogit-'));
  assert.equal(spawnSync(process.execPath, [SCRIPT, 'huella'], { cwd: vacio, encoding: 'utf8' }).status, 1);
});

test('CLI gate-fin y thermos guardan la huella del cwd', () => {
  const dir = repo();
  // El estado vive fuera del repo: si no, el propio archivo (no rastreado) cambiaría la huella.
  const ruta = join(mkdtempSync(join(tmpdir(), 'estado-out-')), 'e.json');
  const env = { ...process.env, ESTADO_PAQUETE: ruta };
  const corre = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { cwd: dir, env, encoding: 'utf8' });
  assert.equal(corre('gate-inicio', '--modo', 'plan', '--plan', 'p.md').status, 0);
  assert.equal(corre('gate-fin', '--estado', 'verde').status, 0);
  assert.equal(corre('thermos', '--plan', 'p.md', '--criticos', '0', '--importantes', '0', '--menores', '0').status, 0);
  const e = JSON.parse(readFileSync(ruta, 'utf8'));
  assert.equal(e.gate.huella, huella(dir));
  assert.equal(e.thermos.huella, huella(dir));
});

test('aplicar guarda args.huella en gate-fin y thermos; validar la acepta', () => {
  let e = aplicar(null, 'gate-inicio', { modo: 'plan', plan: 'p.md' }, AHORA);
  e = aplicar(e, 'gate-fin', { estado: 'verde', huella: 'abc' }, AHORA);
  assert.equal(e.gate.huella, 'abc');
  const t = aplicar(e, 'thermos', { plan: 'p.md', criticos: '0', importantes: '0', menores: '0', huella: 'def' }, AHORA);
  assert.equal(t.thermos.huella, 'def');
  assert.deepEqual(validar(t), []);
  const sin = aplicar(e, 'gate-fin', { estado: 'verde' }, AHORA);
  assert.equal('huella' in sin.gate, false);
});

test('gate-fin verde --cierra-irreversible baja el pendiente y conserva el motivo; sin el flag no toca', () => {
  let e = aplicar(null, 'gate-inicio', { modo: 'todo', 'irreversible-motivo': 'migración 0011' }, AHORA);
  const sin = aplicar(e, 'gate-fin', { estado: 'verde' }, AHORA);
  assert.deepEqual(sin.irreversibles, { pendiente: true, motivo: 'migración 0011' });
  const con = aplicar(e, 'gate-fin', { estado: 'verde', 'cierra-irreversible': 'true' }, AHORA);
  assert.deepEqual(con.irreversibles, { pendiente: false, motivo: 'migración 0011' });
  assert.deepEqual(validar(con), []);
});

test('CLI gate-fin --cierra-irreversible (flag sin valor) cierra el irreversible', () => {
  const dir = mkdtempSync(join(tmpdir(), 'estado-'));
  const ruta = join(dir, 'e.json');
  cli(ruta, 'gate-inicio', '--modo', 'todo', '--irreversible-motivo', 'mig');
  const r = cli(ruta, 'gate-fin', '--estado', 'verde', '--cierra-irreversible');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(readFileSync(ruta, 'utf8')).irreversibles, { pendiente: false, motivo: 'mig' });
});

test('normalizarPlan quita @, ./ y absolutiza a relativa con /', () => {
  const cwd = '/r/repo';
  assert.equal(normalizarPlan('./docs/x/plan.md', cwd), 'docs/x/plan.md');
  assert.equal(normalizarPlan('@docs/x/plan.md', cwd), 'docs/x/plan.md');
  assert.equal(normalizarPlan('/r/repo/docs/x/plan.md', cwd), 'docs/x/plan.md');
});

test('CLI thermos --plan docs/x/plan.md y luego gate-inicio --plan ./docs/x/plan.md conserva el thermos', () => {
  const dir = mkdtempSync(join(tmpdir(), 'estado-'));
  const ruta = join(dir, 'e.json');
  assert.equal(cli(ruta, 'thermos', '--plan', '@docs/x/plan.md', '--criticos', '0', '--importantes', '0', '--menores', '0').status, 0);
  assert.equal(cli(ruta, 'gate-inicio', '--modo', 'plan', '--plan', './docs/x/plan.md').status, 0);
  const e = JSON.parse(readFileSync(ruta, 'utf8'));
  assert.equal(e.plan, 'docs/x/plan.md');
  assert.equal(e.gate.plan, 'docs/x/plan.md');
  assert.ok(e.thermos);
});

test('huella: el JSON de estado y sus temporales, sin ignorar, no la cambian', () => {
  const dir = repo();
  const ruta = join(dir, '.claude', 'estado-paquete.json');
  const base = huella(dir, ruta);
  mkdirSync(join(dir, '.claude'));
  writeFileSync(ruta, '{"a":1}');
  writeFileSync(`${ruta}.tmp-123`, 'x');
  assert.equal(huella(dir, ruta), base);
  writeFileSync(ruta, '{"a":2}');
  assert.equal(huella(dir, ruta), base);
  writeFileSync(join(dir, 'otro.txt'), 'x');
  assert.notEqual(huella(dir, ruta), base);
});

test('huella: el estado rastreado y modificado tampoco la cambia', () => {
  const dir = repo();
  const ruta = join(dir, 'estado.json');
  writeFileSync(ruta, '1');
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', 'estado');
  const base = huella(dir, ruta);
  writeFileSync(ruta, '2');
  assert.equal(huella(dir, ruta), base);
});

test('CLI gate-fin: la huella guardada ignora el estado dentro del repo (ESTADO_PAQUETE relativo)', () => {
  const dir = repo();
  const env = { ...process.env, ESTADO_PAQUETE: '.claude/e.json' };
  const corre = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { cwd: dir, env, encoding: 'utf8' });
  const antes = huella(dir);
  assert.equal(corre('gate-inicio', '--modo', 'plan', '--plan', 'p.md').status, 0);
  assert.equal(corre('gate-fin', '--estado', 'verde').status, 0);
  assert.equal(JSON.parse(readFileSync(join(dir, '.claude', 'e.json'), 'utf8')).gate.huella, antes);
});

test('irreversible --motivo sobre estado vacío deja pendiente con motivo', () => {
  const r = aplicar(null, 'irreversible', { plan: 'a', motivo: 'migración de pedidos' }, AHORA);
  assert.deepEqual(r, { version: 1, plan: 'a', irreversibles: { pendiente: true, motivo: 'migración de pedidos' } });
});

test('irreversible --aprobado quita pendiente y conserva el motivo', () => {
  const previo = aplicar(null, 'irreversible', { plan: 'a', motivo: 'migración de pedidos' }, AHORA);
  const r = aplicar(previo, 'irreversible', { plan: 'a', aprobado: 'true' }, AHORA);
  assert.deepEqual(r.irreversibles, { pendiente: false, motivo: 'migración de pedidos' });
});

test('irreversible sin --motivo ni --aprobado, o con ambos, lanza', () => {
  assert.throws(() => aplicar(null, 'irreversible', { plan: 'a' }, AHORA), /--motivo|--aprobado/);
  assert.throws(() => aplicar(null, 'irreversible', { plan: 'a', motivo: 'x', aprobado: 'true' }, AHORA), /--motivo|--aprobado/);
});

test('irreversible sin --plan lanza y menciona --plan', () => {
  assert.throws(() => aplicar(null, 'irreversible', { motivo: 'x' }, AHORA), /--plan/);
});

test('irreversible con otro plan reinicia el archivo', () => {
  const r = aplicar(completo(), 'irreversible', { plan: 'otro.md', motivo: 'x' }, AHORA);
  assert.deepEqual(r, { version: 1, plan: 'otro.md', irreversibles: { pendiente: true, motivo: 'x' } });
});

test('gate-inicio del mismo plan sin --irreversible-motivo conserva el irreversible pendiente', () => {
  const r = aplicar(completo(), 'gate-inicio', { modo: 'plan', plan: 'docs/a/plan.md' }, AHORA);
  assert.deepEqual(r.irreversibles, { pendiente: true, motivo: 'migración 0011' });
});

test('CLI irreversible: sale 0 con motivo y 1 sin argumentos', () => {
  const dir = mkdtempSync(join(tmpdir(), 'irrev-'));
  const env = { ...process.env, ESTADO_PAQUETE: '.claude/e.json' };
  const corre = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { cwd: dir, env, encoding: 'utf8' });
  assert.equal(corre('irreversible', '--plan', 'p.md', '--motivo', 'm').status, 0);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, '.claude', 'e.json'), 'utf8')).irreversibles, { pendiente: true, motivo: 'm' });
  assert.equal(corre('irreversible', '--plan', 'p.md', '--aprobado').status, 0);
  assert.equal(corre('irreversible', '--plan', 'p.md').status, 1);
});

test('CLI invocado por un symlink también corre', () => {
  const dir = mkdtempSync(join(tmpdir(), 'estado-ln-'));
  const enlace = join(dir, 'estado-ln.mjs');
  symlinkSync(SCRIPT, enlace);
  const r = spawnSync(process.execPath, [enlace, 'huella'], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /estado:/);
});
