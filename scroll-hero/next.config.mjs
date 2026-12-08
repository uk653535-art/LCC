/** @type {import('next').NextConfig} */
const nextConfig = {
  // Fully static: the frame sequence is just files, so this deploys anywhere.
  output: "export",
  images: { unoptimized: true },
  reactStrictMode: true,
  // This app has its own lockfile inside a multi-app repo; pin the trace root.
  outputFileTracingRoot: import.meta.dirname,
};

export default nextConfig;
