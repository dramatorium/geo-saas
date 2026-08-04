import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Depoda birden fazla lockfile var (kök + landing/); kökü açıkça sabitliyoruz.
  turbopack: { root: path.join(__dirname) },
  images: { formats: ["image/webp"] },
};

export default nextConfig;
