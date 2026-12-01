import { marca } from "@/lib/config/marca";

/** Logotipo provisional: icono de casa con llave y el nombre con la tipografía de títulos. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className ?? ""}`}>
      <svg
        aria-hidden="true"
        viewBox="0 0 32 32"
        width="32"
        height="32"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill="var(--primario)" />
        <path
          d="M16 7 6.5 15H9v9.5h5.5v-6h3v6H23V15h2.5Z"
          fill="var(--texto-sobre-primario)"
        />
      </svg>
      <span className="font-titulos text-xl font-extrabold tracking-tight">{marca.nombre}</span>
    </span>
  );
}
