import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdfkit"],
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(nextConfig);
