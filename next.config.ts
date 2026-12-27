import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Fontes e símbolo usados na imagem do card do jogador (lidos do disco na rota da imagem).
  outputFileTracingIncludes: {
    "/g/*/card/*/imagem": ["./src/assets/fonts/*.otf", "./public/coletinho-simbolo-128.png"],
  },
  // O service worker dos avisos precisa ser sempre o mais novo.
  async headers() {
    return [
      {
        // Proteções básicas do navegador: o app não abre dentro de outro site (clickjacking),
        // o link de convite/acesso não vai no Referer para outros sites e câmera/microfone ficam desligados.
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
