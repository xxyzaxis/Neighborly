import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import LocalFont from "next/font/local";
import { headers } from "next/headers";
import type { ReactNode } from "react";

import { LanguageProvider } from "@/i18n/client";
import { Env } from "@/server/env";
import { GetLanguage, GetT } from "@/server/i18n";
import { GetViewer } from "@/server/session";
import { ToastProvider } from "@/ui/toast";

import "@/styles/app.css";

const GeistMono = LocalFont({ src: "../../node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2", variable: "--font-geist-mono", weight: "100 900", adjustFontFallback: false, preload: false });

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return {
		metadataBase: new URL(Env.APP_URL),
		title: { default: `Neighborly: ${T("your neighborhood, finally connected")}`, template: "%s | Neighborly" },
		description: T("Meet your neighbors, discover what's happening nearby, exchange things, and make your local community a better place to live."),
		applicationName: "Neighborly",
		appleWebApp: { capable: true, title: "Neighborly", statusBarStyle: "default" },
		formatDetection: { telephone: false },
	};
}

export const viewport: Viewport = {
	width: "device-width",
	initialScale: 1,
	viewportFit: "cover",
	interactiveWidget: "resizes-content",
	themeColor: [{ media: "(prefers-color-scheme: light)", color: "#faf8f4" }, { media: "(prefers-color-scheme: dark)", color: "#131614" }],
};

export default async function RootLayout(Props: { children: ReactNode }) {
	const [Language, Viewer, Incoming] = await Promise.all([GetLanguage(), GetViewer(), headers()]);
	const Theme = Viewer?.Theme ?? "system";
	return (
		<html lang={Language} data-theme={Theme === "system" ? undefined : Theme} data-theme-choice={Theme} data-no-purchases={Incoming.get("user-agent")?.includes("NoPurchases") || undefined} suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
			<head>
				<script nonce={Incoming.get("x-nonce") ?? undefined} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `(function(){var R=document.documentElement,M=matchMedia("(prefers-color-scheme: dark)");function A(){if(R.dataset.themeChoice==="system")R.dataset.theme=M.matches?"dark":"light"}A();M.addEventListener("change",A);addEventListener("submit",function(E){var F=E.target;if(!F.hasAttribute("action")&&F.getAttribute("role")!=="search"&&!Object.keys(F).some(function(K){return K.indexOf("__reactProps")===0}))E.preventDefault()},true)})()` }} />
			</head>
			<body>
				<LanguageProvider Language={Language}>
					<ToastProvider>{Props.children}</ToastProvider>
				</LanguageProvider>
			</body>
		</html>
	);
}
