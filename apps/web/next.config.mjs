export default {
  output: "standalone",
  devIndicators: false,
  experimental: {proxyClientMaxBodySize:"100mb"},
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: (process.env.API_ORIGIN || "http://127.0.0.1:3090").replace(/\/$/,"") + "/api/:path*",
      },
    ];
  },
};
