import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const resolvedLucideReactPath = import.meta.resolve("lucide-react");
const lucideReactPackagePath = resolvedLucideReactPath.startsWith("file:")
	? fileURLToPath(resolvedLucideReactPath)
	: resolvedLucideReactPath;
const lucideReactPackageRoot = dirname(dirname(dirname(lucideReactPackagePath)));
const lucideReactEsmEntry = resolve(
	lucideReactPackageRoot,
	"dist",
	"esm",
	"lucide-react.js",
);

const nextConfig: NextConfig = {
	webpack(config) {
		config.resolve.alias["lucide-react$"] = lucideReactEsmEntry;
		return config;
	},
	turbopack: {
		resolveAlias: {
			"lucide-react": lucideReactEsmEntry,
		},
	},
};

export default nextConfig;
