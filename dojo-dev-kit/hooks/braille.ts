// Lienzo braille para un `Raster`: cada celda del terminal son 2×4 puntos. Puro: sin `$`.
// Las celdas son tripletas u32 `[codePoint, fg, bg]`, como las pide RasterProps.

export const DEFECTO = 0x01000000

const BRAILLE = 0x2800
const ESPACIO = 0x20
const SUSTITUTO = 0xb7 // «·»
// Bit de cada punto por fila (y % 4) y columna (x % 2) dentro de la celda.
const BIT = [
  [0x01, 0x08],
  [0x02, 0x10],
  [0x04, 0x20],
  [0x40, 0x80],
] as const

// Solo caracteres BMP imprimibles de ancho 1: fuera quedan los anchos (CJK, emoji) y los de control.
function anchoUno(cp: number): boolean {
  if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0) || cp > 0xffff) return false
  if (cp >= 0x1100 && cp <= 0x115f) return false
  if (cp >= 0x2e80 && cp <= 0xa4cf) return false
  if (cp >= 0xac00 && cp <= 0xd7a3) return false
  if (cp >= 0xd800 && cp <= 0xdfff) return false
  if (cp >= 0xf900 && cp <= 0xfaff) return false
  if (cp >= 0xfe30 && cp <= 0xfe4f) return false
  if (cp >= 0xff00 && cp <= 0xff60) return false
  if (cp >= 0xffe0 && cp <= 0xffe6) return false
  return true
}

export class Lienzo {
  readonly columnas: number
  readonly filas: number
  readonly papel: number
  readonly #celdas: Uint32Array
  // Celdas ocupadas por texto: los puntos no las pisan.
  readonly #conTexto = new Set<number>()

  constructor(columnas: number, filas: number, papel: number) {
    this.columnas = columnas
    this.filas = filas
    this.papel = papel
    this.#celdas = new Uint32Array(3 * columnas * filas)
    for (let i = 0; i < columnas * filas; i++) this.#celdas.set([ESPACIO, DEFECTO, papel], 3 * i)
  }

  punto(x: number, y: number, color: number): void {
    if (x < 0 || y < 0 || x >= 2 * this.columnas || y >= 4 * this.filas) return
    const celda = (y >> 2) * this.columnas + (x >> 1)
    if (this.#conTexto.has(celda)) return
    const previo = this.#celdas[3 * celda]!
    const base = previo >= BRAILLE && previo <= BRAILLE + 0xff ? previo : BRAILLE
    this.#celdas[3 * celda] = base | BIT[y & 3]![x & 1]!
    this.#celdas[3 * celda + 1] = color
  }

  texto(col: number, fila: number, texto: string, fg: number, bg?: number): void {
    if (fila < 0 || fila >= this.filas) return
    let x = col
    for (const ch of texto) {
      if (x >= 0 && x < this.columnas) {
        const cp = ch.codePointAt(0)!
        const celda = fila * this.columnas + x
        this.#celdas.set([anchoUno(cp) ? cp : SUSTITUTO, fg, bg ?? this.papel], 3 * celda)
        this.#conTexto.add(celda)
      }
      x++
    }
  }

  celdas(): Uint32Array {
    return this.#celdas
  }
}

// Base64 estándar con relleno de los bytes little-endian de las celdas.
export function aBase64(celdas: Uint32Array): string {
  const bytes = new Uint8Array(celdas.buffer, celdas.byteOffset, celdas.byteLength)
  let texto = ''
  for (let i = 0; i < bytes.length; i += 4096) texto += String.fromCharCode(...bytes.subarray(i, i + 4096))
  return btoa(texto)
}
