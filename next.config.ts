import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Gera um servidor Node autocontido em dist/standalone para VPS e Docker.
  output: "standalone",
};

export default nextConfig;
