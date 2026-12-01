import { proveedorDePagos } from "@/lib/env";

/**
 * Aviso visible mientras los pagos son simulados (sección 0). Es un Server Component:
 * PAGOS_PROVEEDOR no se expone al navegador.
 */
export function BannerBeta() {
  if (proveedorDePagos() !== "simulado") return null;

  return (
    <div
      role="note"
      className="bg-primario px-4 py-2 text-center text-sm font-medium text-texto-sobre-primario"
    >
      Beta: los pagos son simulados y no se cobra nada.
    </div>
  );
}
