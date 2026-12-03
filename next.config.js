/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: { allowedOrigins: ['*'], bodySizeLimit: '5mb' }, // 5mb: upload logo properti
    serverComponentsExternalPackages: ['pg', 'bcryptjs']
  }
};

module.exports = nextConfig;
