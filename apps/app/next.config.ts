import { loadRootEnv } from "@crm/env";
import type { NextConfig } from "next";

loadRootEnv();

const buildDirectory = process.env.APP_BUILD_DIR?.trim() || ".next";
if (!/^\.next(?:-[a-z0-9][a-z0-9-]{0,63})?$/.test(buildDirectory))
	throw new Error("APP_BUILD_DIR must be .next or a .next- directory name");

const apiUrl =
	process.env.API_URL ??
	process.env.NEXT_PUBLIC_API_URL ??
	"http://localhost:3001";

const nextConfig: NextConfig = {
	distDir: buildDirectory,
	env: {
		NEXT_PUBLIC_API_URL: apiUrl,
	},

	transpilePackages: ["@crm/auth", "@crm/db", "@crm/ui"],

	serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg"],

	turbopack: {
		resolveAlias: {
			"@crm/env/load": "./lib/env-noop.ts",
		},
	},

	images: {
		remotePatterns: [
			{ protocol: "https", hostname: "**.blob.vercel-storage.com" },
		],
	},

	experimental: {
		viewTransition: true,
		optimizePackageImports: ["@crm/ui", "@carbon/icons-react", "date-fns"],
	},

	async headers() {
		return [
			{
				source: "/:path*",
				headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
			},
		];
	},
};

export default nextConfig;
