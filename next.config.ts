import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typedRoutes: true,
  // Pin the trace root: a lockfile in a parent directory otherwise makes Next
  // infer the wrong workspace root.
  outputFileTracingRoot: import.meta.dirname,
  // Pages render the guide, the runbooks and the changelog from docs/: ship them with every route.
  outputFileTracingIncludes: {
    "/**": ["./docs/*.md"],
    "/more/handover": ["./docs/*.md"],
    "/more/code": ["./docs/*.md"],
    "/more/guide": ["./docs/*.md"],
  },
};

export default nextConfig;
