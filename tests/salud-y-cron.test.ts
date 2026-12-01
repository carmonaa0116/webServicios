import { describe, expect, it, vi } from "vitest";
import { comprobarBaseDeDatos } from "@/lib/server/salud";
import { cronAutorizado } from "@/lib/server/cron/autorizacion";
import { ejecutarTareas } from "@/lib/server/cron/tareas";

const CONFIG = { supabaseUrl: "https://x.supabase.co", publishableKey: "sb_publishable_x" };

describe("comprobarBaseDeDatos", () => {
  it("es ok si public.salud() devuelve true", async () => {
    const fetch = vi.fn(async () => Response.json(true));
    expect(await comprobarBaseDeDatos({ ...CONFIG, fetch })).toEqual({ ok: true });
    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe("https://x.supabase.co/rest/v1/rpc/salud");
    expect(init.method).toBe("POST");
  });

  it("no es ok ante un error de Postgres, de red o sin configuración", async () => {
    expect(
      await comprobarBaseDeDatos({ ...CONFIG, fetch: async () => new Response("boom", { status: 500 }) }),
    ).toEqual({ ok: false });
    expect(
      await comprobarBaseDeDatos({
        ...CONFIG,
        fetch: async () => {
          throw new Error("ECONNREFUSED");
        },
      }),
    ).toEqual({ ok: false });
    expect(
      await comprobarBaseDeDatos({ supabaseUrl: undefined, publishableKey: undefined, fetch: vi.fn() }),
    ).toEqual({ ok: false });
  });
});

describe("cronAutorizado", () => {
  const secreto = "s".repeat(40);

  it("acepta solo el Bearer exacto", () => {
    expect(cronAutorizado(`Bearer ${secreto}`, secreto)).toBe(true);
    expect(cronAutorizado(`Bearer ${secreto}x`, secreto)).toBe(false);
    expect(cronAutorizado(secreto, secreto)).toBe(false);
    expect(cronAutorizado(null, secreto)).toBe(false);
  });

  it("rechaza todo si CRON_SECRET falta o es demasiado corto", () => {
    expect(cronAutorizado("Bearer ", undefined)).toBe(false);
    expect(cronAutorizado("Bearer corto", "corto")).toBe(false);
  });
});

describe("ejecutarTareas", () => {
  it("ejecuta en orden y un fallo no detiene las siguientes", async () => {
    const orden: string[] = [];
    const alFallar = vi.fn();
    const resultados = await ejecutarTareas(
      [
        { nombre: "a", ejecutar: async () => void orden.push("a") },
        {
          nombre: "b",
          ejecutar: async () => {
            throw new Error("fallo");
          },
        },
        { nombre: "c", ejecutar: async () => void orden.push("c") },
      ],
      alFallar,
    );
    expect(orden).toEqual(["a", "c"]);
    expect(resultados).toEqual([
      { nombre: "a", ok: true },
      { nombre: "b", ok: false },
      { nombre: "c", ok: true },
    ]);
    expect(alFallar).toHaveBeenCalledOnce();
  });
});
