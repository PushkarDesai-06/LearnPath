import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  redirects() {
    return [{ source: "/tutor", destination: "/doubt", permanent: false }];
  },
};

export default nextConfig;
