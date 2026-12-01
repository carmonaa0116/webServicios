import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Comprueba el contraste WCAG 2.1 AA (4,5:1 texto normal; 3:1 elementos gráficos)
// de los tokens de app/globals.css en modo claro y oscuro (sección 9).

const css = readFileSync("app/globals.css", "utf8");

function bloque(selectorInicio: string): string {
  const i = css.indexOf(selectorInicio);
  const abre = css.indexOf("{", i);
  let profundidad = 0;
  for (let j = abre; j < css.length; j++) {
    if (css[j] === "{") profundidad++;
    if (css[j] === "}" && --profundidad === 0) return css.slice(abre, j);
  }
  throw new Error(`No encuentro ${selectorInicio}`);
}

function variables(texto: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [, nombre, valor] of texto.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6});/gi)) vars[nombre] = valor;
  return vars;
}

const claro = variables(bloque(":root {"));
const oscuro = { ...claro, ...variables(bloque("@media (prefers-color-scheme: dark)")) };

function luminancia(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a: string, b: string): number {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

const TEXTO: [string, string][] = [
  ["texto", "fondo"],
  ["texto", "superficie"],
  ["texto", "superficie-suave"],
  ["texto-suave", "fondo"],
  ["texto-suave", "superficie"],
  ["primario", "fondo"],
  ["primario", "superficie"],
  ["texto-sobre-primario", "primario"],
  ["texto-sobre-acento", "acento-boton"],
  ["texto-sobre-acento", "acento-boton-hover"],
  ["exito", "superficie"],
  ["error", "superficie"],
];

const GRAFICOS: [string, string][] = [
  ["estrella", "superficie"],
  ["foco", "fondo"],
];

describe.each([
  ["claro", claro],
  ["oscuro", oscuro],
])("contraste AA en modo %s", (_modo, vars) => {
  it.each(TEXTO)("%s sobre %s ≥ 4,5:1", (frente, fondo) => {
    expect(contraste(vars[frente], vars[fondo])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(GRAFICOS)("%s sobre %s ≥ 3:1", (frente, fondo) => {
    expect(contraste(vars[frente], vars[fondo])).toBeGreaterThanOrEqual(3);
  });
});

it("el naranja de marca no sirve para texto blanco (por eso existe acento-boton)", () => {
  expect(contraste(claro.acento, "#ffffff")).toBeLessThan(4.5);
});
