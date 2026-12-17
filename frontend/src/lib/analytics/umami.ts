import { RUNTIME_CONFIG } from "@/config/runtime";
import type { PrivacyChoices } from "@/lib/consent/privacyChoices";
import { getPrivacyChoices } from "@/lib/consent/privacyChoices";

/** The tracker looks the handler up on `window` by this name. */
export const UMAMI_BEFORE_SEND_NAME = "kunbordUmamiBeforeSend";
export const UMAMI_SCRIPT_ELEMENT_ID = "kunbord-umami";

export interface UmamiConfig {
	/** The tracker script. It decides where it sends: its own server, or Umami Cloud's collector. */
	scriptUrl: string;
	websiteId: string;
}

/**
 * `url` is either the Umami server's address (`https://umami.example.com`, `https://example.com/umami`), which loads
 * `script.js` from it, or the script's own URL from Umami's tracking code (`https://cloud.umami.is/script.js`, or a
 * renamed tracker), used as it is. `null` unless both values are set and `url` is an http(s) URL: then there are no
 * privacy choices to make and nothing contacts an analytics server.
 */
export function parseUmamiConfig(
	url: string | undefined,
	websiteId: string | undefined,
): UmamiConfig | null {
	const id = websiteId?.trim() ?? "";
	if (!url?.trim() || !id) return null;

	let address: URL;
	try {
		address = new URL(url.trim());
	} catch {
		return null;
	}
	if (address.protocol !== "https:" && address.protocol !== "http:") {
		return null;
	}

	if (!address.pathname.endsWith(".js")) {
		address.pathname = `${address.pathname.replace(/\/+$/, "")}/script.js`;
	}
	address.search = "";
	address.hash = "";
	return { scriptUrl: address.href, websiteId: id };
}

/**
 * Set by whoever runs the instance, read when the server starts: `VITE_UMAMI_URL` and `VITE_UMAMI_WEBSITE_ID`
 * (Docs/frontend.md#usage-statistics-umami). Off when either is missing.
 */
export const UMAMI_CONFIG = parseUmamiConfig(
	RUNTIME_CONFIG.umamiUrl,
	RUNTIME_CONFIG.umamiWebsiteId,
);

type UmamiPayload = Record<string, unknown>;
type UmamiBeforeSend = (
	type: string,
	payload: UmamiPayload,
) => UmamiPayload | false;

declare global {
	interface Window {
		[UMAMI_BEFORE_SEND_NAME]?: UmamiBeforeSend;
	}
}

/**
 * The tracker calls this before every send and drops the send on a falsy
 * result. With no `choices` argument it reads the stored choices on each call,
 * so a withdrawal (in this tab, another tab, or by the 12-month expiry) stops
 * the next send without a reload.
 *
 * `type` is `event` for pageviews and events, `performance` for Core Web
 * Vitals, and `identify` or `error` for features Kunbord doesn't use, which
 * are always dropped.
 */
export function umamiBeforeSend(
	type: string,
	payload: UmamiPayload,
	choices: PrivacyChoices | null = getPrivacyChoices(),
): UmamiPayload | false {
	if (!choices?.analytics) return false;
	if (type === "performance") {
		if (!choices.performance) return false;
	} else if (type !== "event") {
		return false;
	}

	const sent = { ...payload };
	if (!choices.referrer) delete sent.referrer;
	if (!choices.deviceDetails) {
		delete sent.screen;
		delete sent.language;
	}
	return sent;
}

/**
 * Adds the tracker once the visitor has turned usage statistics on. Until then
 * nothing contacts the analytics server. The tracker reads `data-performance`
 * once, so turning performance on after this has run takes effect on the next
 * full page load; turning anything off applies at once through
 * `umamiBeforeSend`.
 */
export function loadUmami(config: UmamiConfig, choices: PrivacyChoices): void {
	if (!choices.analytics) return;
	if (document.getElementById(UMAMI_SCRIPT_ELEMENT_ID)) return;

	// Before the script, which looks the handler up when it starts.
	window[UMAMI_BEFORE_SEND_NAME] = (type, payload) =>
		umamiBeforeSend(type, payload);

	const script = document.createElement("script");
	script.id = UMAMI_SCRIPT_ELEMENT_ID;
	script.async = true;
	script.src = config.scriptUrl;
	script.dataset.websiteId = config.websiteId;
	// Query strings can hold invite and password-reset tokens.
	script.dataset.excludeSearch = "true";
	script.dataset.excludeHash = "true";
	script.dataset.beforeSend = UMAMI_BEFORE_SEND_NAME;
	if (choices.performance) script.dataset.performance = "true";
	document.head.appendChild(script);
}
