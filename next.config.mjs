/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Upload de extrato bancário (OFX/CSV/PDF) via Server Action
    serverActions: { bodySizeLimit: "10mb" },
  },
};

export default nextConfig;
