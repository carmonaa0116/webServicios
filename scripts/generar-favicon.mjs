// Genera app/favicon.ico (32 × 32) con el icono provisional, sin dependencias:
// dibuja los píxeles, los codifica como PNG con zlib y los envuelve en un ICO.
// Uso: node scripts/generar-favicon.mjs
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const TAM = 32;
const FONDO = [0x0f, 0x5e, 0x63];
const FIGURA = [0xff, 0xff, 0xff];

// Casa (mismas coordenadas que app/icon.svg).
const CASA = [
  [16, 7], [6.5, 15], [9, 15], [9, 24.5], [14.5, 24.5], [14.5, 18.5],
  [17.5, 18.5], [17.5, 24.5], [23, 24.5], [23, 15], [25.5, 15],
];

function dentro(x, y, poligono) {
  let dentroDe = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const [xi, yi] = poligono[i];
    const [xj, yj] = poligono[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentroDe = !dentroDe;
  }
  return dentroDe;
}

function enEsquinaRedondeada(x, y, radio) {
  const cx = x < radio ? radio : x > TAM - radio ? TAM - radio : x;
  const cy = y < radio ? radio : y > TAM - radio ? TAM - radio : y;
  return (x - cx) ** 2 + (y - cy) ** 2 > radio ** 2;
}

const filas = [];
for (let y = 0; y < TAM; y++) {
  const fila = [0]; // filtro "None"
  for (let x = 0; x < TAM; x++) {
    const px = x + 0.5;
    const py = y + 0.5;
    if (enEsquinaRedondeada(px, py, 8)) fila.push(0, 0, 0, 0);
    else if (dentro(px, py, CASA)) fila.push(...FIGURA, 255);
    else fila.push(...FONDO, 255);
  }
  filas.push(...fila);
}

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = TABLA_CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function bloque(tipo, datos) {
  const longitud = Buffer.alloc(4);
  longitud.writeUInt32BE(datos.length);
  const tipoYDatos = Buffer.concat([Buffer.from(tipo, "ascii"), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(tipoYDatos));
  return Buffer.concat([longitud, tipoYDatos, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(TAM, 0);
ihdr.writeUInt32BE(TAM, 4);
ihdr[8] = 8; // bits por canal
ihdr[9] = 6; // RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  bloque("IHDR", ihdr),
  bloque("IDAT", deflateSync(Buffer.from(filas))),
  bloque("IEND", Buffer.alloc(0)),
]);

const cabecera = Buffer.alloc(6);
cabecera.writeUInt16LE(0, 0);
cabecera.writeUInt16LE(1, 2); // icono
cabecera.writeUInt16LE(1, 4); // una imagen
const entrada = Buffer.alloc(16);
entrada[0] = TAM;
entrada[1] = TAM;
entrada.writeUInt16LE(1, 4);
entrada.writeUInt16LE(32, 6);
entrada.writeUInt32LE(png.length, 8);
entrada.writeUInt32LE(6 + 16, 12);

writeFileSync(new URL("../app/favicon.ico", import.meta.url), Buffer.concat([cabecera, entrada, png]));
console.log("✔ app/favicon.ico generado");
