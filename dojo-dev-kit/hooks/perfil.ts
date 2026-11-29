// Perfil de un archivo (la textura del mapa) y rutas del plan y de git. Puro: sin `$`.

export type Perfil = { lineas: number; filas: [sangria: number, largo: number][] }

const TOPE = 255

// Una fila por línea (muestreada si hay más de `maxFilas`): dónde empieza el código y dónde acaba.
export function perfilDe(texto: string, maxFilas = 120): Perfil {
  const lineas = texto.replace(/\n$/, '').split('\n')
  const n = Math.min(lineas.length, maxFilas)
  const filas: Perfil['filas'] = []
  for (let i = 0; i < n; i++) {
    const linea = lineas[Math.floor((i * lineas.length) / n)]!.replaceAll('\t', '    ').trimEnd()
    filas.push([Math.min(linea.length - linea.trimStart().length, TOPE), Math.min(linea.length, TOPE)])
  }
  return { lineas: lineas.length, filas }
}

// Rutas del repo que nombra el plan: entre backticks, con al menos una carpeta y una extensión.
export function rutasDelPlan(texto: string): string[] {
  const rutas = new Set<string>()
  for (const [, crudo] of texto.matchAll(/`([^`\s]+)`/g)) {
    const ruta = crudo!.replace(/^@/, '').replace(/^\.\//, '')
    if (ruta.startsWith('/') || /^[a-z]+:/i.test(ruta) || !ruta.includes('/')) continue
    if (/\.[a-z0-9]{1,6}$/i.test(ruta)) rutas.add(ruta)
  }
  return [...rutas]
}

// `git status --porcelain -z`: entradas separadas por NUL y sin comillas; un renombre o copia trae después la ruta
// vieja, que se salta. Los borrados no están para dibujarse. Las rutas vienen desde la raíz del repo: con el prefijo
// de la sesión (`git rev-parse --show-prefix`) quedan relativas a ella y lo de fuera se descarta.
export function rutasDeGitStatus(salida: string, prefijo = ''): string[] {
  const rutas: string[] = []
  const partes = salida.split('\0')
  for (let i = 0; i < partes.length; i++) {
    const entrada = partes[i]!
    if (entrada.length < 4) continue
    const codigo = entrada.slice(0, 2)
    if (codigo.includes('R') || codigo.includes('C')) i++
    if (codigo.includes('D')) continue
    const ruta = entrada.slice(3)
    if (ruta.endsWith('/') || !ruta.startsWith(prefijo)) continue
    rutas.push(ruta.slice(prefijo.length))
  }
  return rutas
}

// Lo de `git status` que pertenece al paquete: lo que el plan nombra o lo que vive en una carpeta que el plan
// nombra. Lo demás (archivos sueltos sin commitear de otra cosa) sería ruido. Sin rutas en el plan, nada.
export function alAlcanceDelPlan(rutas: string[], delPlan: string[]): string[] {
  const carpetas = new Set(delPlan.map((r) => r.split('/').slice(0, -1).join('/')))
  return rutas.filter((r) => delPlan.includes(r) || carpetas.has(r.split('/').slice(0, -1).join('/')))
}
