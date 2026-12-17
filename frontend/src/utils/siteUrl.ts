import { RUNTIME_CONFIG } from "@/config/runtime";

/** This instance's public origin (no trailing slash), from `VITE_SITE_ORIGIN`. Empty when it isn't set. */
function getSiteOrigin(): string {
	return RUNTIME_CONFIG.siteOrigin.replace(/\/$/, "");
}

/** Absolute URL for a site path starting with `/`, or the path itself without `VITE_SITE_ORIGIN`. */
export function absoluteSitePath(path: string): string {
	const p =
		!path || path === "/" ? "/" : path.startsWith("/") ? path : `/${path}`;
	return `${getSiteOrigin()}${p}`;
}
