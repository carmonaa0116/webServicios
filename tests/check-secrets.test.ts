import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// Simula el directorio .next/static de un build de prueba y ejecuta el script real.
let directorio: string;

function buildDePrueba(contenido: string): string {
  directorio = mkdtempSync(join(tmpdir(), "check-secrets-"));
  const chunks = join(directorio, "chunks");
  mkdirSync(chunks);
  writeFileSync(join(chunks, "pagina.js"), contenido);
  return directorio;
}

function ejecutar(dir: string, env: Record<string, string> = {}) {
  return spawnSync(process.execPath, ["scripts/check-secrets.mjs", dir], {
    env: { PATH: process.env.PATH ?? "", NODE_ENV: "test", ...env },
    encoding: "utf8",
  });
}

afterEach(() => {
  if (directorio) rmSync(directorio, { recursive: true, force: true });
});

describe("pnpm check:secrets", () => {
  it("detecta una clave sb_secret_ plantada en el build", () => {
    const r = ejecutar(buildDePrueba('const k="sb_secret_PLANTADAaPropositoParaElTest";'));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("secret key de Supabase");
    // Nunca imprime el secreto.
    expect(r.stderr).not.toContain("PLANTADAaPropositoParaElTest");
  });

  it("detecta un JWT antiguo con rol service_role", () => {
    const cabecera = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url");
    const payload = Buffer.from('{"iss":"supabase","role":"service_role"}').toString("base64url");
    const r = ejecutar(buildDePrueba(`x="${cabecera}.${payload}.firmaFalsaDePrueba123"`));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("service_role");
  });

  it("detecta el valor de CRON_SECRET aunque no tenga un formato conocido", () => {
    const secreto = "valor-del-cron-muy-largo-1234567890";
    const r = ejecutar(buildDePrueba(`a("${secreto}")`), { CRON_SECRET: secreto });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("CRON_SECRET");
  });

  it("detecta claves de Resend, de Stripe y secretos de webhook", () => {
    for (const muestra of ["re_12345678_abcdefghijk", "sk_live_abcdefghijklmn", "whsec_abcdefghijklmnop"]) {
      const r = ejecutar(buildDePrueba(`k="${muestra}"`));
      expect(r.status, muestra).toBe(1);
      rmSync(directorio, { recursive: true, force: true });
    }
  });

  it("pasa con un build limpio (incluida la publishable key, que es pública)", () => {
    const r = ejecutar(buildDePrueba('const k="sb_publishable_esto_es_publico";'));
    expect(r.status).toBe(0);
  });
});
