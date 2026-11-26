import {MetadataRoute} from 'next';

export default function robots(): MetadataRoute.Robots {
    return {
        rules: {
            userAgent: '*',
            allow: '/',
            disallow: ['/studio/', '/admin', '/partner'],
        },
        sitemap: 'https://lama-cash.com/sitemap.xml',
    };
}
