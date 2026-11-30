export const PANE = 'dojo-dev-kit'

// «con el mod» como palabra completa: «con el modelo» o «con el modo oscuro» no la encienden.
const FRASE = /\bcon el mod\b(?!\p{L})/u

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

// «con el mod» en el prompt, sin distinguir mayúsculas ni tildes.
export function pideMod(texto: string): boolean {
  return FRASE.test(normalizar(texto))
}

// Filas que pide el panel cuando puede llevar el mapa (el bloque sobre el prompt; el dock lo ignora).
export const FILAS_CON_MAPA = 18

export function abrir(
  $: { ui: { open: (a: { id: string; title: string; rows?: number }) => Promise<unknown> } },
  conMapa = false,
) {
  return $.ui.open(conMapa ? { id: PANE, title: 'Paquete', rows: FILAS_CON_MAPA } : { id: PANE, title: 'Paquete' })
}

// Limpia `.`/`..` de una ruta: relativa al cwd si la ruta está bajo él o es relativa; con `/` siempre.
// Igual que `normalizarPlan` de scripts/estado.mjs.
function normalizarRuta(ruta: string, cwd?: string): string {
  const partes = (r: string) => {
    const pila: string[] = []
    for (const p of r.split('/')) {
      if (p === '' || p === '.') continue
      if (p === '..' && pila.length > 0 && pila.at(-1) !== '..') pila.pop()
      else pila.push(p)
    }
    return pila
  }
  const limpia = ruta.replaceAll('\\', '/').replace(/^@/, '')
  if (cwd === undefined || cwd === '') return `${limpia.startsWith('/') ? '/' : ''}${partes(limpia).join('/')}`
  const base = partes(cwd)
  const destino = partes(limpia.startsWith('/') ? limpia : `${cwd}/${limpia}`)
  let comun = 0
  while (comun < base.length && comun < destino.length && base[comun] === destino[comun]) comun++
  return [...Array<string>(base.length - comun).fill('..'), ...destino.slice(comun)].join('/')
}

// Ruta del plan en el prompt: de las `*.md` nombradas, la que lleva «plan» en el nombre; si no, la última.
// Sin `@` ni `./`, relativa al cwd y con `/`, como la guarda estado.mjs.
export function rutaDelPlan(texto: string, cwd?: string): string | undefined {
  const rutas = [...texto.matchAll(/[^\s`'",()]+\.md\b/g)].map((m) => m[0])
  const ruta = rutas.find((r) => /plan/i.test(r.split('/').at(-1) ?? '')) ?? rutas.at(-1)

  return ruta === undefined ? undefined : normalizarRuta(ruta, cwd)
}
