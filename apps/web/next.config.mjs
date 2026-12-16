export default {
  output: "standalone",
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: "http://127.0.0.1:3090/api/:path*",
      },
    ];
  },
};
