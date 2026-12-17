/**
 * Settings read when the server starts, not when the app is built, so one published image works for every instance.
 * The server takes them from its environment and puts them in a meta tag on each page (RootDocument); the browser
 * reads them back from there. Never add a secret: every visitor can see them.
 */
export interface RuntimeConfig {
	/** The address people open Kunbord on, for the image in link previews. Compose sets it to PUBLIC_URL. */
	siteOrigin: string;
	/** Umami's address or tracker script URL. Off without it. */
	umamiUrl: string;
	/** The website's ID in Umami. Also needed for usage statistics. */
	umamiWebsiteId: string;
}

export const RUNTIME_CONFIG_META_NAME = "kunbord-config";

const EMPTY_CONFIG: RuntimeConfig = {
	siteOrigin: "",
	umamiUrl: "",
	umamiWebsiteId: "",
};

export function configFromEnv(
	env: Record<string, string | undefined>,
): RuntimeConfig {
	return {
		siteOrigin: env.VITE_SITE_ORIGIN ?? "",
		umamiUrl: env.VITE_UMAMI_URL ?? "",
		umamiWebsiteId: env.VITE_UMAMI_WEBSITE_ID ?? "",
	};
}

/** Everything off when the tag is missing, as in a test. */
export function configFromDocument(doc: Document): RuntimeConfig {
	const content = doc.querySelector<HTMLMetaElement>(
		`meta[name="${RUNTIME_CONFIG_META_NAME}"]`,
	)?.content;
	return content ? { ...EMPTY_CONFIG, ...JSON.parse(content) } : EMPTY_CONFIG;
}

export const RUNTIME_CONFIG: RuntimeConfig =
	typeof window === "undefined"
		? configFromEnv(process.env)
		: configFromDocument(document);
