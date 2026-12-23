import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Every page is private to the person who is logged in, so nothing is prerendered or cached.
  cacheComponents: false,
  poweredByHeader: false,
  serverExternalPackages: ['@ffmpeg-installer/ffmpeg', '@ffprobe-installer/ffprobe', '@huggingface/transformers'],
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'same-origin' },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'X-Robots-Tag', value: 'noindex' },
      ],
    }];
  },
};
export default nextConfig;
