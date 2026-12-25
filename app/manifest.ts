import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BelaClub",
    short_name: "BelaClub",
    description:
      "Plataforma privada para conectar clientes con escorts verificadas.",
    start_url: "/escorts",
    display: "standalone",
    background_color: "#050505",
    theme_color: "#050505",
    icons: [
      {
        src: "/favicon.png",
        sizes: "96x96",
        type: "image/png",
      },
    ],
  };
}
