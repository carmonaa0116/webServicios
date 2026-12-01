import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { erroresDeConfiguracion, esDsnDeLaUE } from "@/lib/config/comprobaciones-build.mjs";

describe("erroresDeConfiguracion", () => {
  it("rechaza producción con pagos simulados sin beta cerrada", () => {
    const errores = erroresDeConfiguracion({ VERCEL_ENV: "production", PAGOS_PROVEEDOR: "simulado" });
    expect(errores.some((e) => e.includes("BETA_CERRADA"))).toBe(true);
  });

  it("acepta producción con pagos simulados y beta cerrada", () => {
    expect(
      erroresDeConfiguracion({ VERCEL_ENV: "production", PAGOS_PROVEEDOR: "simulado", BETA_CERRADA: "true" }),
    ).toEqual([]);
  });

  it("trata la ausencia de PAGOS_PROVEEDOR como simulado", () => {
    expect(erroresDeConfiguracion({ VERCEL_ENV: "production" }).length).toBe(1);
  });

  it("acepta previews y desarrollo con pagos simulados", () => {
    expect(erroresDeConfiguracion({ VERCEL_ENV: "preview", PAGOS_PROVEEDOR: "simulado" })).toEqual([]);
    expect(erroresDeConfiguracion({})).toEqual([]);
  });

  it("rechaza el modo demo en producción", () => {
    const errores = erroresDeConfiguracion({
      VERCEL_ENV: "production",
      BETA_CERRADA: "true",
      NEXT_PUBLIC_DEMO_MODE: "true",
    });
    expect(errores.some((e) => e.includes("NEXT_PUBLIC_DEMO_MODE"))).toBe(true);
  });

  it("rechaza proveedores desconocidos y Stripe antes de la fase 9", () => {
    expect(erroresDeConfiguracion({ PAGOS_PROVEEDOR: "paypal" }).length).toBeGreaterThan(0);
    expect(erroresDeConfiguracion({ PAGOS_PROVEEDOR: "stripe" }).length).toBeGreaterThan(0);
  });

  it("exige un DSN de Sentry de la UE", () => {
    expect(esDsnDeLaUE("https://abc@o1.ingest.de.sentry.io/2")).toBe(true);
    expect(esDsnDeLaUE("https://abc@o1.ingest.us.sentry.io/2")).toBe(false);
    expect(erroresDeConfiguracion({ SENTRY_DSN: "https://abc@o1.ingest.sentry.io/2" }).length).toBe(1);
  });
});

describe("scripts/comprobar-build.mjs (lo que ejecuta pnpm build antes de next build)", () => {
  function ejecutar(env: Record<string, string>) {
    const base = { ...process.env };
    delete base.VERCEL_ENV;
    delete base.PAGOS_PROVEEDOR;
    delete base.BETA_CERRADA;
    delete base.NEXT_PUBLIC_DEMO_MODE;
    return spawnSync(process.execPath, ["scripts/comprobar-build.mjs"], {
      env: { ...base, ...env },
      encoding: "utf8",
    });
  }

  it("detiene el build con VERCEL_ENV=production y PAGOS_PROVEEDOR=simulado sin BETA_CERRADA", () => {
    const r = ejecutar({ VERCEL_ENV: "production", PAGOS_PROVEEDOR: "simulado" });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("BETA_CERRADA");
  });

  it("deja seguir el build con BETA_CERRADA=true", () => {
    const r = ejecutar({ VERCEL_ENV: "production", PAGOS_PROVEEDOR: "simulado", BETA_CERRADA: "true" });
    expect(r.status).toBe(0);
  });
});
