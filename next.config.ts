import type { NextConfig } from "next";

const Config: NextConfig = {
	output: "standalone",
	poweredByHeader: false,
	devIndicators: false,
	serverExternalPackages: ["sharp", "pg", "web-push", "nodemailer"],
	experimental: { serverActions: { bodySizeLimit: "2mb" } },
	headers: async () => [
		{
			source: "/:path*",
			headers: [
				{ key: "X-Content-Type-Options", value: "nosniff" },
				{ key: "X-Frame-Options", value: "DENY" },
				{ key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
				{ key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=(self)" },
				{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
			],
		},
	],
};

export default Config;
