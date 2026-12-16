import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  // The workspace root is two levels up; tracing must not climb past it.
  outputFileTracingRoot: new URL("../..", import.meta.url).pathname,
};

export default nextConfig;
