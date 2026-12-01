import type { MetadataRoute } from "next";
import { marca } from "@/lib/config/marca";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: marca.nombre,
    short_name: marca.nombreCorto,
    description: marca.lema,
    lang: "es-ES",
    start_url: "/",
    display: "standalone",
    background_color: "#fbf8f4",
    theme_color: "#0f5e63",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
