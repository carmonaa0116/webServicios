import { describe, expect, it } from "vitest";
import { limpiarEvento, limpiarTexto } from "@/lib/sentry/limpiar";

describe("limpieza de datos personales para Sentry", () => {
  it("oculta emails y teléfonos españoles", () => {
    expect(limpiarTexto("Error al enviar a laura.m@example.com")).toBe("Error al enviar a [email]");
    expect(limpiarTexto("Llamar al 666 123 456 o +34 912.345.678")).toBe(
      "Llamar al [teléfono] o [teléfono]",
    );
  });

  it("no toca importes, fechas ni códigos de ticket", () => {
    const texto = "TK-2026-000123 por 1.234,56 € el 01/12/2026";
    expect(limpiarTexto(texto)).toBe(texto);
  });

  it("quita usuario, cookies, cabeceras sensibles y datos de la petición", () => {
    const evento = limpiarEvento({
      message: "fallo de ana@example.com",
      user: { id: "u1", email: "ana@example.com", ip_address: "1.2.3.4" },
      request: {
        url: "https://web/x",
        cookies: { sb: "token" },
        query_string: "email=ana@example.com",
        data: { telefono: "666123456" },
        headers: { Authorization: "Bearer x", Cookie: "sb=1", "User-Agent": "test" },
      },
      extra: { anidado: [{ texto: "escribe a pepe@example.com" }] },
    });
    expect(evento.user).toBeUndefined();
    expect(evento.request).toEqual({ url: "https://web/x", headers: { "User-Agent": "test" } });
    expect(evento.message).toBe("fallo de [email]");
    expect(JSON.stringify(evento.extra)).not.toContain("pepe@example.com");
  });

  it("procesa entradas largas maliciosas en poco tiempo (sin ReDoS)", () => {
    const malicioso = `${"a".repeat(50_000)}@${"b.".repeat(20_000)}`;
    const inicio = performance.now();
    limpiarTexto(malicioso);
    expect(performance.now() - inicio).toBeLessThan(500);
  });
});
