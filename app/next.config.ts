import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdfkit"],
  // pdfkit lit quelques fichiers de son dossier au moment de l'exécution : ils doivent suivre le code déployé.
  outputFileTracingIncludes: { "/**": ["./node_modules/pdfkit/js/**/*"] },
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(nextConfig);
