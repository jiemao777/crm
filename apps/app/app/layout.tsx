import "@crm/ui/globals.css";
import { Toaster } from "@crm/ui/components/sonner";
import { TooltipProvider } from "@crm/ui/components/tooltip";
import { COLOR_THEME_SCRIPT } from "@crm/ui/lib/color-theme";
import { UI_STYLE_SCRIPT } from "@crm/ui/lib/ui-style";
import { cn } from "@crm/ui/lib/utils";
import type { Metadata } from "next";
import { Geist_Mono } from "next/font/google";
import Script from "next/script";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { ThemeProvider } from "@/components/theme-provider";
import { getAppTitle, isIngchoBrand } from "@/lib/branding";
import { LanguageProvider } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { getRequestLanguage, getRequestTranslation } from "@/lib/i18n-server";
import { TRPCReactProvider } from "@/lib/trpc/client";

const fontMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
	const appTitle = getAppTitle();
	const ingchoBrand = isIngchoBrand();
	return {
		title: {
			default: appTitle,
			template: `%s · ${appTitle}`,
		},
		description: await getRequestTranslation("app.description"),
		robots: { index: false, follow: false },
		appleWebApp: { capable: true, title: appTitle, statusBarStyle: "default" },
		icons: ingchoBrand
			? {
					icon: {
						url: "/brands/ingcho/favicon-32.png?v=1",
						type: "image/png",
						sizes: "32x32",
					},
					apple: "/brands/ingcho/icon-192.png?v=1",
				}
			: {
					icon: [
						{
							url: "/favicon.ico?v=pangoo-20261117",
							type: "image/x-icon",
							sizes: "256x256",
						},
						{ url: "/favicon.svg?v=pangoo-20261117", type: "image/svg+xml" },
						{
							url: "/favicon-96x96.png?v=pangoo-20261117",
							type: "image/png",
							sizes: "96x96",
						},
					],
					apple: "/apple-touch-icon.png?v=pangoo-mobile-20261128",
				},
		manifest: ingchoBrand
			? "/brands/ingcho/site.webmanifest?v=1"
			: "/site.webmanifest?v=pangoo-mobile-20261128",
	};
}

export default async function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	const language = await getRequestLanguage();

	return (
		<html
			lang={localeFor(language)}
			translate="no"
			suppressHydrationWarning
			className={cn(fontMono.variable, "h-full antialiased")}
		>
			<head>
				<meta name="google" content="notranslate" />
				<Script id="crm-color-theme" strategy="beforeInteractive">
					{COLOR_THEME_SCRIPT}
				</Script>
				<Script id="crm-ui-style" strategy="beforeInteractive">
					{UI_STYLE_SCRIPT}
				</Script>
			</head>
			<body className="flex min-h-full flex-col font-sans">
				<NuqsAdapter>
					<TRPCReactProvider>
						<ThemeProvider>
							<LanguageProvider initialLanguage={language}>
								<TooltipProvider>{children}</TooltipProvider>
								<Toaster richColors />
							</LanguageProvider>
						</ThemeProvider>
					</TRPCReactProvider>
				</NuqsAdapter>
			</body>
		</html>
	);
}
