import { Logo } from "@/components/Logo";
import { marca } from "@/lib/config/marca";

// Página provisional de la fase 1a. El inicio con buscador y secciones llega en la fase 4.
export default function Inicio() {
  return (
    <main id="contenido" className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-12">
      <Logo />
      <h1>Profesionales del hogar de confianza en {marca.ciudad}</h1>
      <p className="text-lg text-texto-suave">
        Estamos preparando {marca.nombre}. Muy pronto podrás pedir presupuesto a fontaneros,
        electricistas y otros profesionales de tu barrio, hablar con ellos y pagar sin salir de
        la web.
      </p>
    </main>
  );
}
