const path = require('path');
const { applyNextAuthUrlDefaults } = require('./utils/resolveAuthUrl');

applyNextAuthUrlDefaults();

const { CODESPACE_NAME, GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN } = process.env;
const allowedDevOrigins = ['192.168.0.79', '10.96.36.234', '192.168.9.166'];
if (CODESPACE_NAME && GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN) {
  allowedDevOrigins.push(`${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`);
}

const sharpBinaries = ['./node_modules/@img/sharp-linux-x64/**/*', './node_modules/@img/sharp-libvips-linux-x64/**/*'];

module.exports = {
  // Keep the Codespaces dev badge from intercepting fixed mobile navigation.
  ...(CODESPACE_NAME ? { devIndicators: false } : {}),
  // Turbopack's persistent dev cache can grow to multi-GB SST files and stall on compaction
  // in constrained Codespaces disks/CPUs; disable it there while keeping the default elsewhere.
  ...(CODESPACE_NAME ? { experimental: { turbopackFileSystemCacheForDev: false } } : {}),
  // Shown in the admin sidebar footer; read from package.json at build time so it never goes stale.
  env: { NEXT_PUBLIC_APP_VERSION: require('./package.json').version },
  outputFileTracingRoot: path.resolve(__dirname),
  // react-syntax-highlighter is CommonJS but requires refractor, which is ESM-only. Left external, Vercel's
  // runtime throws ERR_REQUIRE_ESM and every page that renders markdown code (the issue board) returns 500.
  // Bundling both lets the bundler resolve the ESM import itself.
  transpilePackages: ['react-syntax-highlighter', 'refractor'],
  // sharp loads libvips (a shared library) at runtime through its native addon, which file tracing can't see, so
  // the Vercel function shipped without it ("libvips-cpp.so ... cannot open shared object file").
  // Attachment handling on the issue routes uses sharp, so include the Linux binaries for those routes.
  outputFileTracingIncludes: {
    '/api/submit-issue': sharpBinaries,
    '/api/issues': sharpBinaries,
    '/api/issueboard/**': sharpBinaries
  },
  turbopack: {
    root: path.resolve(__dirname)
  },
  i18n: {
    locales: ['en', 'de'],
    defaultLocale: 'en',
    localeDetection: false
  },
  allowedDevOrigins,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'www.nasa.gov',
        pathname: '/**'
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**'
      },
      {
        protocol: 'https',
        hostname: 'images.pexels.com',
        pathname: '/**'
      },
      {
        protocol: 'https',
        hostname: 'pixabay.com',
        pathname: '/**'
      },
      {
        protocol: 'https',
        hostname: 'www.google.com',
        pathname: '/**'
      }
    ],
    unoptimized: true
  },
  reactStrictMode: true,
  async redirects() {
    return [
      // Codespaces can leave the browser on the tunnel postback after sign-in.
      ...(CODESPACE_NAME && process.env.NODE_ENV === 'development'
        ? [
            {
              source: '/auth/postback/tunnel',
              has: [{ type: 'query', key: 'tunnel', value: '1' }],
              destination: '/write',
              permanent: false
            }
          ]
        : []),
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'www.singhbuildstech.com' }],
        destination: 'https://singhbuildstech.com/:path*',
        permanent: true
      },
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'portfolio-web-wheat.vercel.app' }],
        destination: 'https://singhbuildstech.com/:path*',
        permanent: true
      }
    ];
  }
};
