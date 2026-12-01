import { expect, test } from "@playwright/test";

const CABECERAS_OBLIGATORIAS = [
  "content-security-policy",
  "strict-transport-security",
  "x-content-type-options",
  "referrer-policy",
  "permissions-policy",
];

test("la home responde con todas las cabeceras de seguridad", async ({ request }) => {
  const respuesta = await request.get("/");
  expect(respuesta.status()).toBe(200);
  const cabeceras = respuesta.headers();
  for (const nombre of CABECERAS_OBLIGATORIAS) expect(cabeceras[nombre], nombre).toBeTruthy();
  expect(cabeceras["x-powered-by"]).toBeUndefined();
  expect(cabeceras["content-security-policy"]).toContain("frame-ancestors 'none'");
});

test("una ruta privada recibe una CSP con nonce distinto en cada petición", async ({ request }) => {
  const nonce = async () => {
    const csp = (await request.get("/admin")).headers()["content-security-policy"];
    return /'nonce-([^']+)'/.exec(csp ?? "")?.[1];
  };
  const [a, b] = [await nonce(), await nonce()];
  expect(a).toBeTruthy();
  expect(a).not.toBe(b);
});

test("las respuestas de la API también llevan las cabeceras", async ({ request }) => {
  const cabeceras = (await request.get("/api/salud")).headers();
  for (const nombre of CABECERAS_OBLIGATORIAS) expect(cabeceras[nombre], nombre).toBeTruthy();
});

test("/api/salud no expone detalles internos", async ({ request }) => {
  const respuesta = await request.get("/api/salud");
  // Sin Supabase local responde 503; con la base de datos arriba, 200.
  expect([200, 503]).toContain(respuesta.status());
  expect(await respuesta.json()).toEqual({ estado: respuesta.status() === 200 ? "ok" : "error" });
  expect(respuesta.headers()["cache-control"]).toContain("no-store");
});

test("el cron rechaza peticiones sin CRON_SECRET", async ({ request }) => {
  expect((await request.get("/api/cron/tareas")).status()).toBe(401);
  const conToken = await request.post("/api/cron/tareas", {
    headers: { Authorization: "Bearer inventado-pero-largo-0123456789abcdef" },
  });
  expect(conToken.status()).toBe(401);
});

test("el manifest y los iconos existen y usan la marca", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.name).toBe("webServicios");
  expect((await request.get("/icon.svg")).status()).toBe(200);
  expect((await request.get("/favicon.ico")).status()).toBe(200);
  expect((await request.get("/apple-icon")).status()).toBe(200);
});

test("el banner de beta se muestra con pagos simulados", async ({ request }) => {
  const html = await (await request.get("/")).text();
  expect(html).toContain("Beta: los pagos son simulados y no se cobra nada.");
});
