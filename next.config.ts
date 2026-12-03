import type { NextConfig } from "next";
import { assertNoPilotInProductionBuild } from "./src/lib/pilotSignInGate";

// HR docs pilot sign-in is local-only: refuse to build or start for production with its flag set.
assertNoPilotInProductionBuild(process.env);

const nextConfig: NextConfig = {
  turbopack: {
    root: __dirname,
  },
  devIndicators: false,
  images: {
    // Google account profile photos, used for the signed-in employee's
    // avatar in the sidebar.
    remotePatterns: [
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
    ],
  },
};

export default nextConfig;
