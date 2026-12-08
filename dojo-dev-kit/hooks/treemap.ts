// Treemap «squarified» (Bruls, Huizing y van Wijk, 2000) y reparto por carpeta. Puro: sin `$`.
// Las cajas van en puntos braille: 2 por columna y 4 por fila del terminal.

export type Rect = { x: number; y: number; w: number; h: number }
export type Ubicado = { grupos: { nombre: string; rect: Rect; marco: boolean }[]; archivos: { ruta: string; rect: Rect }[] }

type Flotante = { x: number; y: number; w: number; h: number }

// La peor proporción de una fila de áreas tendida a lo largo de `lado`.
function peor(fila: number[], lado: number): number {
  const suma = fila.reduce((s, a) => s + a, 0)
  const max = Math.max(...fila)
  const min = Math.min(...fila)
  return Math.max((lado * lado * max) / (suma * suma), (suma * suma) / (lado * lado * min))
}

function enFlotantes(areas: number[], caja: Flotante): Flotante[] {
  const salida: Flotante[] = []
  let libre = { ...caja }
  let i = 0
  while (i < areas.length) {
    const lado = Math.min(libre.w, libre.h)
    const fila = [areas[i]!]
    while (i + fila.length < areas.length && peor([...fila, areas[i + fila.length]!], lado) <= peor(fila, lado))
      fila.push(areas[i + fila.length]!)
    const suma = fila.reduce((s, a) => s + a, 0)
    // La fila ocupa una franja a lo largo del lado corto; el resto queda libre.
    if (libre.w >= libre.h) {
      const ancho = libre.h > 0 ? suma / libre.h : 0
      let y = libre.y
      for (const a of fila) {
        const alto = ancho > 0 ? a / ancho : 0
        salida.push({ x: libre.x, y, w: ancho, h: alto })
        y += alto
      }
      libre = { x: libre.x + ancho, y: libre.y, w: libre.w - ancho, h: libre.h }
    } else {
      const alto = libre.w > 0 ? suma / libre.w : 0
      let x = libre.x
      for (const a of fila) {
        const ancho = alto > 0 ? a / alto : 0
        salida.push({ x, y: libre.y, w: ancho, h: alto })
        x += ancho
      }
      libre = { x: libre.x, y: libre.y + alto, w: libre.w, h: libre.h - alto }
    }
    i += fila.length
  }
  return salida
}

// Bordes redondeados por separado: dos vecinos comparten el mismo borde entero, sin huecos ni solapes.
function entero(f: Flotante): Rect {
  const x = Math.round(f.x)
  const y = Math.round(f.y)
  return { x, y, w: Math.round(f.x + f.w) - x, h: Math.round(f.y + f.h) - y }
}

export function squarify(pesos: number[], caja: Rect): Rect[] {
  if (pesos.length === 0) return []
  const total = pesos.reduce((s, p) => s + Math.max(p, 0), 0) || 1
  const orden = pesos.map((p, i) => ({ i, p: Math.max(p, 0) })).sort((a, b) => b.p - a.p)
  const areas = orden.map(({ p }) => (p / total) * caja.w * caja.h || Number.EPSILON)
  const rects = enFlotantes(areas, caja).map(entero)
  const salida: Rect[] = new Array(pesos.length)
  orden.forEach(({ i }, k) => (salida[i] = rects[k]!))
  return salida
}

function carpeta(ruta: string): string {
  return ruta.split('/').slice(0, -1).join('/')
}

function padre(c: string): string | undefined {
  return c === '' ? undefined : c.split('/').slice(0, -1).join('/')
}

// El sufijo de carpeta más corto que no se repite entre los grupos.
function nombres(carpetas: string[]): string[] {
  return carpetas.map((c) => {
    if (c === '') return '.'
    const partes = c.split('/')
    for (let n = 1; n <= partes.length; n++) {
      const sufijo = partes.slice(-n).join('/')
      if (carpetas.every((o) => o === c || o.split('/').slice(-n).join('/') !== sufijo)) return sufijo
    }
    return c
  })
}

const ALTO_NOMBRE = 4
// Tamaño mínimo, en celdas, de un grupo que lleva marco: con menos, el marco se come el cuerpo.
export const MARCO_MIN = { columnas: 4, filas: 3 }

export function ubicar(archivos: { ruta: string; peso: number }[], caja: Rect, maxGrupos = 8): Ubicado {
  const grupos = new Map<string, { ruta: string; peso: number }[]>()
  for (const a of archivos) grupos.set(carpeta(a.ruta), [...(grupos.get(carpeta(a.ruta)) ?? []), a])
  const peso = (c: string) => grupos.get(c)!.reduce((s, a) => s + a.peso, 0)
  // Pliega la carpeta más liviana en su padre hasta caber; sin padre posible, une las dos más livianas.
  while (grupos.size > maxGrupos) {
    const livianas = [...grupos.keys()].sort((a, b) => peso(a) - peso(b))
    const mover = livianas.find((c) => padre(c) !== undefined)
    const [origen, destino] =
      mover !== undefined ? [mover, padre(mover)!] : [livianas[0]!, livianas[1]!]
    grupos.set(destino, [...(grupos.get(destino) ?? []), ...grupos.get(origen)!])
    grupos.delete(origen)
  }
  const carpetas = [...grupos.keys()]
  // Los grupos se reparten en celdas enteras: su nombre cae justo en una fila del terminal.
  const enCeldas = { x: caja.x / 2, y: caja.y / 4, w: Math.floor(caja.w / 2), h: Math.floor(caja.h / 4) }
  const rectsGrupo = squarify(carpetas.map(peso), enCeldas).map((r) => ({ x: r.x * 2, y: r.y * 4, w: r.w * 2, h: r.h * 4 }))
  const etiquetas = nombres(carpetas)
  const salida: Ubicado = { grupos: [], archivos: [] }
  carpetas.forEach((c, i) => {
    const rect = rectsGrupo[i]!
    const marco = rect.w / 2 >= MARCO_MIN.columnas && rect.h / 4 >= MARCO_MIN.filas
    salida.grupos.push({ nombre: etiquetas[i]!, rect, marco })
    // Con marco, el cuerpo queda 1 celda dentro por los cuatro lados; sin él, debajo de la fila del nombre.
    const cuerpo = marco
      ? { x: rect.x + 2, y: rect.y + 4, w: rect.w - 4, h: rect.h - 8 }
      : { x: rect.x, y: rect.y + ALTO_NOMBRE, w: rect.w, h: Math.max(rect.h - ALTO_NOMBRE, 0) }
    const propios = grupos.get(c)!
    squarify(propios.map((a) => a.peso), cuerpo).forEach((r, k) => salida.archivos.push({ ruta: propios[k]!.ruta, rect: r }))
  })
  return salida
}
