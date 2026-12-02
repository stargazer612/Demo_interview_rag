import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow both localhost and 127.0.0.1 during local/dev preview testing.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  // Keep pdf.js outside the server bundle so its worker file stays resolvable.
  serverExternalPackages: ["pdf-parse", "pdfjs-dist"],
};

export default nextConfig;
