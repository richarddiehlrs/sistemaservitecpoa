/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Upload de extrato bancário (OFX/CSV/PDF) via Server Action
    serverActions: { bodySizeLimit: "10mb" },
  },
  eslint: {
    // O lint roda em desenvolvimento; não bloqueia o build de produção.
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
