import type { NextConfig } from 'next';

const config: NextConfig = {
  async headers() {
    const privateHeaders = [
      { key: 'Cache-Control', value: 'private, no-store' },
      { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
      { key: 'X-Frame-Options', value: 'DENY' },
    ];
    return ['/panel/:path*', '/admin/:path*'].map(source => ({ source, headers: privateHeaders }));
  },
};

export default config;
