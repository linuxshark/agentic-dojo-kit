// Genera assets/aviso.wav: PCM 16-bit mono 44,1 kHz, 0,25 s, dos tonos cortos. Sin dependencias.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const TASA = 44100
const DURACION = 0.25
const TONOS = [
  { desde: 0, hasta: 0.11, hz: 880 },
  { desde: 0.14, hasta: 0.25, hz: 1175 },
]

const muestras = Math.round(TASA * DURACION)
const datos = Buffer.alloc(muestras * 2)
for (let i = 0; i < muestras; i++) {
  const t = i / TASA
  const tono = TONOS.find((x) => t >= x.desde && t < x.hasta)
  if (!tono) continue
  // Entrada y salida de 8 ms para que no haya clics.
  const borde = Math.min(1, (t - tono.desde) / 0.008, (tono.hasta - t) / 0.008)
  datos.writeInt16LE(Math.round(Math.sin(2 * Math.PI * tono.hz * t) * 0.4 * borde * 32767), i * 2)
}

const cabecera = Buffer.alloc(44)
cabecera.write('RIFF', 0)
cabecera.writeUInt32LE(36 + datos.length, 4)
cabecera.write('WAVE', 8)
cabecera.write('fmt ', 12)
cabecera.writeUInt32LE(16, 16)
cabecera.writeUInt16LE(1, 20) // PCM
cabecera.writeUInt16LE(1, 22) // mono
cabecera.writeUInt32LE(TASA, 24)
cabecera.writeUInt32LE(TASA * 2, 28)
cabecera.writeUInt16LE(2, 32)
cabecera.writeUInt16LE(16, 34)
cabecera.write('data', 36)
cabecera.writeUInt32LE(datos.length, 40)

const destino = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'aviso.wav')
mkdirSync(dirname(destino), { recursive: true })
writeFileSync(destino, Buffer.concat([cabecera, datos]))
