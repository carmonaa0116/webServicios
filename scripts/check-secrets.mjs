// pnpm check:secrets — tras el build, busca secretos en lo que se envía al navegador
// (sección 12.7). Falla si encuentra alguno.
//
// Uso: node scripts/check-secrets.mjs [directorio]   (por defecto, .next/static)
//
// Busca:
//  - patrones de claves conocidos (secret key de Supabase, JWT con rol service_role,
//    claves de Resend y de Stripe, secretos de webhooks);
//  - el valor literal de cada variable secreta presente en el entorno del build.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const PATRONES = [
  { nombre: "secret key de Supabase", regex: /sb_secret_[A-Za-z0-9_-]{8,}/ },
  { nombre: "clave de Resend", regex: /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{8,}/ },
  { nombre: "clave secreta de Stripe", regex: /\b[sr]k_(?:live|test)_[A-Za-z0-9]{10,}/ },
  { nombre: "secreto de webhook", regex: /\bwhsec_[A-Za-z0-9+/=]{10,}/ },
];

// Variables cuyo valor nunca puede aparecer en el navegador.
const VARIABLES_SECRETAS = [
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "CRON_SECRET",
  "CRON_SECRET_STAGING",
  "DATA_ENCRYPTION_KEY",
  "RATE_LIMIT_SECRET",
  "SERVER_RPC_SECRET",
  "RESEND_API_KEY",
  "RESEND_WEBHOOK_SECRET",
  "TURNSTILE_SECRET_KEY",
  "SENTRY_AUTH_TOKEN",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STAGING_PASSWORD",
  "SUPABASE_DB_PASSWORD",
];

const EXTENSIONES = new Set([".js", ".mjs", ".cjs", ".json", ".html", ".css", ".txt", ".map", ".rsc"]);

function* archivos(directorio) {
  for (const nombre of readdirSync(directorio)) {
    const ruta = join(directorio, nombre);
    if (statSync(ruta).isDirectory()) yield* archivos(ruta);
    else if (EXTENSIONES.has(nombre.slice(nombre.lastIndexOf(".")))) yield ruta;
  }
}

/** Busca JWT cuyo payload declare el rol service_role (claves antiguas de Supabase). */
function jwtServiceRole(texto) {
  const jwt = /eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g;
  for (const coincidencia of texto.matchAll(jwt)) {
    try {
      const payload = Buffer.from(coincidencia[1], "base64url").toString("utf8");
      if (/"role"\s*:\s*"service_role"/.test(payload)) return true;
    } catch {
      // No es un JWT válido: se ignora.
    }
  }
  return false;
}

export function buscarSecretos(directorio, env = process.env) {
  const valores = VARIABLES_SECRETAS.map((nombre) => [nombre, env[nombre]]).filter(
    ([, valor]) => typeof valor === "string" && valor.length >= 8,
  );
  const hallazgos = [];

  for (const ruta of archivos(directorio)) {
    const texto = readFileSync(ruta, "utf8");
    const archivo = relative(process.cwd(), ruta);
    for (const { nombre, regex } of PATRONES) {
      if (regex.test(texto)) hallazgos.push({ archivo, motivo: nombre });
    }
    if (jwtServiceRole(texto)) hallazgos.push({ archivo, motivo: "JWT con rol service_role" });
    for (const [nombre, valor] of valores) {
      if (texto.includes(valor)) hallazgos.push({ archivo, motivo: `valor de ${nombre}` });
    }
  }
  return hallazgos;
}

const esPrincipal = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (esPrincipal) {
  const directorio = process.argv[2] ?? join(".next", "static");
  if (!existsSync(directorio)) {
    console.error(`✖ No existe ${directorio}. Ejecuta antes pnpm build.`);
    process.exit(2);
  }
  const hallazgos = buscarSecretos(directorio);
  if (hallazgos.length > 0) {
    // Nunca se imprime el secreto: solo el archivo y el tipo.
    console.error("✖ Hay secretos en los archivos que se envían al navegador:");
    for (const { archivo, motivo } of hallazgos) console.error(`  - ${archivo}: ${motivo}`);
    process.exit(1);
  }
  console.log(`✔ Sin secretos en ${directorio}.`);
}
