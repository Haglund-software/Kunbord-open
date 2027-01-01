import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import type { createStore } from "jotai";
import { Provider as JotaiProvider } from "jotai";
import { useTheme } from "next-themes";
import type { ReactNode } from "react";
import { lazy, Suspense, useEffect, useLayoutEffect } from "react";
import { AppUpdateNotice } from "@/components/ui/common/AppUpdateNotice";
import { Provider } from "@/components/ui/common/provider";
import { Toaster } from "@/components/ui/common/toaster";
import { RUNTIME_CONFIG, RUNTIME_CONFIG_META_NAME } from "@/config/runtime";
import { AuthConfigSync } from "@/lib/auth/AuthConfigSync";
import { SignOutCleanup } from "@/lib/auth/signOutCleanup";
import appCss from "@/styles/global.css?url";
import {
	SITE_DESCRIPTION,
	SITE_NAME,
	siteWideSocialMeta,
} from "@/utils/siteSeo";
import soraFontUrl from "../fonts/Sora-VariableFont_wght.woff2?url";

const useIsomorphicLayoutEffect =
	typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Chakra default semantic `colors.bg`: white in light, black in dark */
const THEME_COLOR_LIGHT = "#ffffff";
const THEME_COLOR_DARK = "#000000";

// Lazy load devtools to avoid SSR issues
const DevTools = lazy(() => import("../components/DevTools"));

interface MyRouterContext {
	queryClient: QueryClient;
	/** The app's Jotai store, made with the router. RootComponent provides it to the tree. */
	store: ReturnType<typeof createStore>;
}

export const Route = createRootRouteWithContext<MyRouterContext>()({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
			{ title: SITE_NAME },
			{ name: "description", content: SITE_DESCRIPTION },
			...siteWideSocialMeta(),
			{ name: "apple-mobile-web-app-title", content: "Kunbord" },
		],
		links: [
			{
				// Same hashed /assets URL as the @font-face in styles/global.css.
				rel: "preload",
				href: soraFontUrl,
				as: "font",
				type: "font/woff2",
				crossOrigin: "anonymous",
			},
			{ rel: "stylesheet", href: appCss },
			{ rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
			{
				rel: "icon",
				href: "/favicon-32x32.png",
				sizes: "32x32",
				type: "image/png",
			},
			{ rel: "icon", href: "/favicon.ico", sizes: "48x48" },
			{
				rel: "apple-touch-icon",
				href: "/apple-touch-icon.png",
				sizes: "180x180",
			},
			{ rel: "manifest", href: "/manifest.json" },
		],
	}),
	component: RootComponent,
	shellComponent: RootDocument,
});

function RootDocument({ children }: { children: ReactNode }) {
	// The language is English until the signed-in user's preference loads; useApplyAppDocumentPrefs then sets it. The
	// pages email links open are in the email's language instead (applyEmailLinkLanguage).
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<HeadContent />
				{/* In the head, so it is there before any script in the body reads it. */}
				<meta
					name={RUNTIME_CONFIG_META_NAME}
					content={JSON.stringify(RUNTIME_CONFIG)}
				/>
				<meta name="color-scheme" content="light dark" />
				<meta
					name="theme-color"
					content={THEME_COLOR_LIGHT}
					media="(prefers-color-scheme: light)"
				/>
				<meta
					name="theme-color"
					content={THEME_COLOR_DARK}
					media="(prefers-color-scheme: dark)"
				/>
			</head>
			<body>
				{/* Around the root route, not in RootComponent: the router renders the root's loading and error screens outside
				    RootComponent, and they use Chakra. */}
				<Provider>{children}</Provider>
				<Scripts />
			</body>
		</html>
	);
}

/**
 * The `theme-color` metas in RootDocument follow the OS scheme, and the
 * browser uses the first one whose media matches. The app theme can differ
 * from the OS, so once it is known, point every theme-color meta at it.
 */
function ThemeColorMetaSync() {
	const { resolvedTheme } = useTheme();

	useIsomorphicLayoutEffect(() => {
		if (!resolvedTheme) return;
		const content =
			resolvedTheme === "dark" ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;
		for (const meta of document.querySelectorAll<HTMLMetaElement>(
			'meta[name="theme-color"]',
		)) {
			meta.content = content;
		}
	}, [resolvedTheme]);

	return null;
}

function RootComponent() {
	const { store } = Route.useRouteContext();

	return (
		<JotaiProvider store={store}>
			<ThemeColorMetaSync />
			<SignOutCleanup />
			<AuthConfigSync />
			<Outlet />

			{/* Here, not in _app, so the public pages get it too. */}
			<Toaster />
			<AppUpdateNotice />
			{import.meta.env.DEV && (
				<Suspense fallback={null}>
					<DevTools />
				</Suspense>
			)}
		</JotaiProvider>
	);
}
