// Se ejecuta antes de `next build` (script "build" de package.json).
// next.config.ts repite la misma comprobación por si alguien lanza `next build` directamente.
import { erroresDeConfiguracion } from "../lib/config/comprobaciones-build.mjs";

const errores = erroresDeConfiguracion(process.env);

if (errores.length > 0) {
  console.error("✖ El build se detiene por la configuración del entorno:");
  for (const error of errores) console.error(`  - ${error}`);
  process.exit(1);
}

console.log("✔ Configuración del entorno válida para el build.");
