import type { NextConfig } from "next";

const apiUrl = process.env.API_URL ?? "http://localhost:8787";

const nextConfig: NextConfig = {
  transpilePackages: ["@soundalike/contracts"],
  agentRules: false,
  experimental: { proxyClientMaxBodySize: "11mb", agentUpgrade: false },
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${apiUrl}/v1/:path*` }];
  },
};

export default nextConfig;
