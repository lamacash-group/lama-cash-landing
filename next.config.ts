import type { NextConfig } from "next";
import createNextIntlPlugin from 'next-intl/plugin';

// Туннели (ngrok, cloudflared) для локальной разработки: без них dev-сервер не отдаёт JS чужому домену,
// страницы не гидрируются, и формы уходят без JavaScript. Хост без https:// и порта, через запятую.
const devTunnelHosts = (process.env.DEV_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((host) => host.trim().replace(/^https?:\/\//, '').replace(/[:/].*$/, ''))
    .filter(Boolean);

const nextConfig: NextConfig = {
    allowedDevOrigins: ['d6bd-195-191-73-117.ngrok-free.app', '192.168.0.249', ...devTunnelHosts],
    images: {
        formats: ['image/avif', 'image/webp'],
        remotePatterns: [
            {
                protocol: 'https',
                hostname: 'cdn.sanity.io',
                port: '',
                pathname: '/**',
            },
        ],
        deviceSizes: [640, 768, 1024, 1280, 1920],
        imageSizes: [16, 32, 48, 64, 96, 128, 256],
    },
    async redirects() {
        return [
            {
                source: '/uk',
                destination: '/',
                permanent: true,
            },
            {
                source: '/uk/:path*',
                destination: '/:path*',
                permanent: true,
            },
        ];
    },
    async headers() {
        return [
            {
                source: '/:path*',
                headers: [
                    {
                        key: 'X-Frame-Options',
                        value: 'SAMEORIGIN',
                    },
                    {
                        key: 'Strict-Transport-Security',
                        value: 'max-age=63072000; includeSubDomains; preload',
                    },
                    {
                        key: 'X-Content-Type-Options',
                        value: 'nosniff',
                    },
                    {
                        key: 'Referrer-Policy',
                        value: 'strict-origin-when-cross-origin',
                    },
                    {
                        key: 'Cross-Origin-Opener-Policy',
                        value: 'same-origin',
                    },
                ],
            },
        ];
    },
};

const withNextIntl = createNextIntlPlugin(
    './request.ts'
);
export default withNextIntl(nextConfig);
