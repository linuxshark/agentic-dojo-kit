// Mapa braille del paquete: qué archivos entran y cómo se ve un cuadro en un instante. Puro: sin `$`.
import { DEFECTO, Lienzo, aBase64 } from './braille'
import type { Modelo } from './modelo'
import type { Perfil } from './perfil'
import { ubicar } from './treemap'
import type { Rect } from './treemap'

export type Paleta = {
  papel: number
  tenue: number
  leido: number
  editado: number
  hecho: number
  etiquetaFg: number
  nombre: number
  linea: number
}

export const OSCURA: Paleta = {
  papel: DEFECTO,
  tenue: 0x555555,
  leido: 0x999999,
  editado: 0xd97757,
  hecho: 0x788c5d,
  etiquetaFg: 0x111111,
  nombre: 0xbbbbbb,
  linea: 0x555555,
}

export const CLARA: Paleta = {
  papel: DEFECTO,
  tenue: 0xbbbbbb,
  leido: 0x777777,
  editado: 0xc4623f,
  hecho: 0x5f7a3f,
  etiquetaFg: 0xffffff,
  nombre: 0x444444,
  linea: 0xcccccc,
}

export const MAX_ARCHIVOS = 200

const DESTELLO_MS = 1000
const PULSO_MS = 3000
const ETIQUETA_MS = 5 * 60_000
const TERMINADOS: readonly string[] = ['completed', 'failed', 'killed']
const EXPONENTE_AREA = 0.7
const LINEAS_SIN_PERFIL = 20

export type EntradaCuadro = {
  columnas: number
  filas: number
  paleta: Paleta
  movimiento: boolean
  archivos: string[]
  // `null`: no se pudo leer (contorno punteado); ausente: aún no leído (contorno).
  perfiles: Record<string, Perfil | null>
  modelo: Modelo
  hechos: string[]
}

// Editados ∪ nombrados por el plan; pasado el tope quedan los tocados más recientemente. Una ruta del plan
// que no se pudo leer (`null`) y nadie editó no está en la raíz: se omite, sería solo un contorno vacío.
export function seleccion(m: Modelo, delPlan: string[], perfiles: Record<string, unknown> = {}): string[] {
  const existentes = delPlan.filter((r) => perfiles[r] !== null || m.editados.includes(r))
  const todas = [...new Set([...m.editados, ...existentes])]
  if (todas.length <= MAX_ARCHIVOS) return todas
  const toque = (r: string) => m.toques[r] ?? -Infinity
  return todas.sort((a, b) => toque(b) - toque(a)).slice(0, MAX_ARCHIVOS)
}

function mezcla(a: number, b: number, t: number): number {
  const canal = (s: number) => Math.round(((a >> s) & 255) + ((((b >> s) & 255) - ((a >> s) & 255)) * t)) << s
  return canal(16) | canal(8) | canal(0)
}

// Agentes vivos con una edición reciente: llevan etiqueta y su archivo pulsa.
function conEtiqueta(e: EntradaCuadro, ahora: number) {
  return Object.values(e.modelo.agentes).filter(
    (a) => a.ultimoEditado && !TERMINADOS.includes(a.estado) && ahora - a.ultimoEditado.en < ETIQUETA_MS && e.archivos.includes(a.ultimoEditado.ruta),
  )
}

export function contorno(l: Lienzo, r: Rect, color: number, paso: number) {
  // Un archivo de 1 punto de ancho o de alto no tiene bordes que trazar: queda su punto, nunca desaparece.
  if (r.w < 2 || r.h < 2) {
    if (r.w > 0 && r.h > 0) l.punto(r.x, r.y, color)
    return
  }
  for (let x = r.x; x < r.x + r.w - 1; x += paso) {
    l.punto(x, r.y, color)
    l.punto(x, r.y + r.h - 2, color)
  }
  for (let y = r.y; y < r.y + r.h - 1; y += paso) {
    l.punto(r.x, y, color)
    l.punto(r.x + r.w - 2, y, color)
  }
}

// Cada fila del perfil es una fila de puntos: de la sangría al largo, escalados al ancho del rect.
// Se deja un punto libre abajo y a la derecha: separa un archivo del vecino.
function textura(l: Lienzo, r: Rect, p: Perfil, color: number) {
  const alto = r.h - 1
  const ancho = r.w - 1
  if (alto <= 0 || ancho <= 0) return
  const maxLargo = Math.max(40, ...p.filas.map(([, largo]) => largo))
  for (let j = 0; j < alto; j++) {
    const [sangria, largo] = p.filas[Math.floor((j * p.filas.length) / alto)]!
    const desde = r.x + Math.round((sangria / maxLargo) * ancho)
    const hasta = r.x + Math.round((largo / maxLargo) * ancho)
    for (let x = desde; x < hasta; x++) l.punto(x, r.y + j, color)
  }
}

function destello(l: Lienzo, r: Rect, edad: number, base: number, fondo: number) {
  const t = edad / DESTELLO_MS
  const radio = 3 + 9 * Math.sqrt(t)
  const color = mezcla(base, fondo, t)
  const [cx, cy] = [r.x + r.w / 2, r.y + r.h / 2]
  for (let k = 0; k < 64; k++) {
    const ang = (k / 64) * 2 * Math.PI
    l.punto(Math.round(cx + radio * Math.cos(ang)), Math.round(cy + radio * Math.sin(ang) * 0.9), color)
  }
}

// Recuadro de una carpeta en celdas: `╭─ nombre ─╮`, lados `│` y `╰──╯`. El nombre largo se corta con «…».
function marco(l: Lienzo, r: Rect, nombre: string, p: Paleta) {
  const [col, fila, ancho, alto] = [r.x / 2, r.y / 4, r.w / 2, r.h / 4]
  const cabe = ancho - 5
  const n = nombre.length <= cabe ? nombre : cabe >= 2 ? `…${nombre.slice(-(cabe - 1))}` : ''
  if (n === '') l.texto(col, fila, `╭${'─'.repeat(ancho - 2)}╮`, p.linea)
  else {
    l.texto(col, fila, '╭─ ', p.linea)
    l.texto(col + 3, fila, n, p.nombre)
    l.texto(col + 3 + n.length, fila, ` ${'─'.repeat(ancho - 5 - n.length)}╮`, p.linea)
  }
  for (let f = fila + 1; f < fila + alto - 1; f++) {
    l.texto(col, f, '│', p.linea)
    l.texto(col + ancho - 1, f, '│', p.linea)
  }
  l.texto(col, fila + alto - 1, `╰${'─'.repeat(ancho - 2)}╯`, p.linea)
}

export function cuadro(e: EntradaCuadro, ahora: number): string {
  const { paleta: p, modelo: m } = e
  const l = new Lienzo(e.columnas, e.filas, p.papel)
  const peso = (r: string) => Math.max(e.perfiles[r]?.lineas ?? LINEAS_SIN_PERFIL, 4) ** EXPONENTE_AREA
  const u = ubicar(e.archivos.map((ruta) => ({ ruta, peso: peso(ruta) })), { x: 0, y: 0, w: 2 * e.columnas, h: 4 * e.filas })
  const etiquetados = conEtiqueta(e, ahora)
  const pulsando = new Set(etiquetados.filter((a) => ahora - a.ultimoEditado!.en < PULSO_MS).map((a) => a.ultimoEditado!.ruta))
  // El destello se apaga hacia el gris tenue: el papel puede ser el color por defecto, que no se mezcla.
  const fondo = p.tenue

  // Marcos antes que los archivos: sus celdas son texto y los puntos no las pisan.
  for (const g of u.grupos) if (g.marco) marco(l, g.rect, g.nombre, p)

  for (const { ruta, rect } of u.archivos) {
    let color = e.hechos.includes(ruta) ? p.hecho : m.editados.includes(ruta) ? p.editado : p.tenue
    if (e.movimiento && pulsando.has(ruta) && Math.floor(ahora / 300) % 2 === 0) color = mezcla(color, 0xffffff, 0.35)
    const perfil = e.perfiles[ruta]
    if (perfil && perfil.filas.length > 0) {
      // Cajita: contorno del archivo y su textura dentro; si no cabe, solo el contorno.
      contorno(l, rect, color, 1)
      if (rect.w >= 4 && rect.h >= 4) textura(l, { x: rect.x + 1, y: rect.y + 1, w: rect.w - 2, h: rect.h - 2 }, perfil, color)
    } else contorno(l, rect, color, perfil === null ? 2 : 1)
  }
  if (e.movimiento)
    for (const { ruta, rect } of u.archivos) {
      const edad = ahora - (m.toques[ruta] ?? -Infinity)
      if (edad >= 0 && edad < DESTELLO_MS) destello(l, rect, edad, p.editado, fondo)
    }

  for (const g of u.grupos) {
    if (g.marco) continue
    const col = g.rect.x / 2
    const ancho = g.rect.w / 2
    const nombre = g.nombre.length > ancho - 1 ? `…${g.nombre.slice(-(ancho - 2))}` : g.nombre
    if (ancho < 3) continue
    l.texto(col, g.rect.y / 4, nombre, p.nombre)
    l.texto(col + nombre.length + 1, g.rect.y / 4, '─'.repeat(Math.max(ancho - nombre.length - 2, 0)), p.linea)
  }

  // Etiquetas al final: el texto gana sobre los puntos. Si chocan, se corren una fila o se omiten.
  const ocupadas: { fila: number; desde: number; hasta: number }[] = []
  for (const a of etiquetados) {
    const destino = u.archivos.find((x) => x.ruta === a.ultimoEditado!.ruta)
    if (!destino) continue
    const texto = ` ${a.nombre} `.slice(0, e.columnas)
    const centro = Math.floor((destino.rect.x + destino.rect.w / 2) / 2)
    const desde = Math.min(Math.max(centro - Math.floor(texto.length / 2), 0), e.columnas - texto.length)
    const base = Math.floor((destino.rect.y + destino.rect.h / 2) / 4)
    const fila = [base, base + 1, base - 1].find(
      (f) => f >= 0 && f < e.filas && ocupadas.every((o) => o.fila !== f || o.hasta <= desde || desde + texto.length <= o.desde),
    )
    if (fila === undefined) continue
    l.texto(desde, fila, texto, p.etiquetaFg, p.editado)
    ocupadas.push({ fila, desde, hasta: desde + texto.length })
  }

  return aBase64(l.celdas())
}

// ¿Hay algo que animar? Un toque reciente de un archivo del mapa o un archivo que pulsa.
export function hayMovimiento(e: EntradaCuadro, ahora: number): boolean {
  if (!e.movimiento) return false
  if (e.archivos.some((r) => ahora - (e.modelo.toques[r] ?? -Infinity) < DESTELLO_MS)) return true
  return conEtiqueta(e, ahora).some((a) => ahora - a.ultimoEditado!.en < PULSO_MS)
}

// Qué perfiles leer en este tick: los nunca leídos y los editados después de su última lectura.
export function porLeer(
  archivos: string[],
  toques: Record<string, number>,
  leidoEn: Record<string, number>,
  max = 20,
): string[] {
  return archivos.filter((r) => leidoEn[r] === undefined || (toques[r] ?? -Infinity) > leidoEn[r]!).slice(0, max)
}
