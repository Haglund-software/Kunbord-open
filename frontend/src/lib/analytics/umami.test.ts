/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import type { PrivacyChoices } from "@/lib/consent/privacyChoices";
import {
	ALL_ANALYTICS,
	NO_ANALYTICS,
	PRIVACY_CHOICES_VERSION,
	savePrivacyChoices,
} from "@/lib/consent/privacyChoices";
import type { UmamiConfig } from "./umami";
import {
	loadUmami,
	parseUmamiConfig,
	UMAMI_BEFORE_SEND_NAME,
	UMAMI_SCRIPT_ELEMENT_ID,
	umamiBeforeSend,
} from "./umami";

const config: UmamiConfig = {
	scriptUrl: "https://umami.example.com/script.js",
	websiteId: "a4ad836a-0477-4a28-a768-018a564154d7",
};

function choices(overrides: Partial<PrivacyChoices> = {}): PrivacyChoices {
	return {
		version: PRIVACY_CHOICES_VERSION,
		decidedAt: new Date().toISOString(),
		...ALL_ANALYTICS,
		...overrides,
	};
}

const pageview = {
	website: config.websiteId,
	screen: "1920x1080",
	language: "nb-NO",
	title: "Board – Kunbord",
	hostname: "kunbord.example.com",
	url: "/archive",
	referrer: "https://example.com/",
};

describe("parseUmamiConfig", () => {
	it("is off unless both the address and the website ID are set", () => {
		expect(parseUmamiConfig(undefined, undefined)).toBeNull();
		expect(parseUmamiConfig("", "")).toBeNull();
		expect(parseUmamiConfig("https://umami.example.com", "")).toBeNull();
		expect(parseUmamiConfig("https://umami.example.com", "  ")).toBeNull();
		expect(parseUmamiConfig(undefined, config.websiteId)).toBeNull();
		expect(parseUmamiConfig(" ", config.websiteId)).toBeNull();
	});

	it("is off for an address that isn't an http(s) URL", () => {
		expect(parseUmamiConfig("umami.example.com", config.websiteId)).toBeNull();
		expect(
			parseUmamiConfig("javascript:alert(1)", config.websiteId),
		).toBeNull();
		expect(
			parseUmamiConfig("ftp://umami.example.com", config.websiteId),
		).toBeNull();
	});

	it("loads script.js from the server's address", () => {
		for (const url of [
			"https://umami.example.com",
			"https://umami.example.com/",
			" https://umami.example.com/?x=1#y ",
		]) {
			expect(parseUmamiConfig(url, ` ${config.websiteId} `)).toEqual(config);
		}
		expect(
			parseUmamiConfig("http://localhost:3999", config.websiteId)?.scriptUrl,
		).toBe("http://localhost:3999/script.js");
	});

	it("uses a script URL as it is, so Umami Cloud and renamed trackers work", () => {
		expect(
			parseUmamiConfig("https://cloud.umami.is/script.js", config.websiteId)
				?.scriptUrl,
		).toBe("https://cloud.umami.is/script.js");
		expect(
			parseUmamiConfig("https://cloud.umami.is", config.websiteId)?.scriptUrl,
		).toBe("https://cloud.umami.is/script.js");
		expect(
			parseUmamiConfig(
				"https://stats.example.com/umami/stats.js?v=2",
				config.websiteId,
			)?.scriptUrl,
		).toBe("https://stats.example.com/umami/stats.js");
	});

	it("keeps a path, for Umami served under one", () => {
		for (const url of [
			"https://example.com/umami/",
			"https://example.com/umami",
		]) {
			expect(parseUmamiConfig(url, config.websiteId)?.scriptUrl).toBe(
				"https://example.com/umami/script.js",
			);
		}
	});
});

describe("umamiBeforeSend", () => {
	afterEach(() => {
		localStorage.clear();
	});

	it("drops everything without a choice or after decline", () => {
		expect(umamiBeforeSend("event", pageview, null)).toBe(false);
		expect(
			umamiBeforeSend("event", pageview, choices({ ...NO_ANALYTICS })),
		).toBe(false);
	});

	it("sends the full pageview when everything is allowed", () => {
		expect(umamiBeforeSend("event", pageview, choices())).toEqual(pageview);
	});

	it("removes the referrer when that is off", () => {
		const sent = umamiBeforeSend(
			"event",
			pageview,
			choices({ referrer: false }),
		);
		expect(sent).not.toHaveProperty("referrer");
		expect(sent).toHaveProperty("screen", "1920x1080");
	});

	it("removes screen size and language when device details are off", () => {
		const sent = umamiBeforeSend(
			"event",
			pageview,
			choices({ deviceDetails: false }),
		);
		expect(sent).not.toHaveProperty("screen");
		expect(sent).not.toHaveProperty("language");
		expect(sent).toHaveProperty("referrer", "https://example.com/");
	});

	it("doesn't change the payload it was given", () => {
		umamiBeforeSend(
			"event",
			pageview,
			choices({ ...NO_ANALYTICS, analytics: true }),
		);
		expect(pageview).toHaveProperty("referrer");
		expect(pageview).toHaveProperty("screen");
	});

	it("drops performance unless that is on, and strips it the same way", () => {
		const vitals = { ...pageview, lcp: 1200, inp: 80, cls: 0.01 };
		expect(
			umamiBeforeSend("performance", vitals, choices({ performance: false })),
		).toBe(false);
		const sent = umamiBeforeSend(
			"performance",
			vitals,
			choices({ referrer: false, deviceDetails: false }),
		);
		expect(sent).toMatchObject({ lcp: 1200, inp: 80, cls: 0.01 });
		expect(sent).not.toHaveProperty("referrer");
		expect(sent).not.toHaveProperty("screen");
	});

	it("always drops identify and error sends", () => {
		expect(umamiBeforeSend("identify", pageview, choices())).toBe(false);
		expect(umamiBeforeSend("error", pageview, choices())).toBe(false);
	});

	it("reads the latest stored choice on each call", () => {
		savePrivacyChoices(ALL_ANALYTICS);
		expect(umamiBeforeSend("event", pageview)).toEqual(pageview);
		savePrivacyChoices(NO_ANALYTICS);
		expect(umamiBeforeSend("event", pageview)).toBe(false);
	});
});

describe("loadUmami", () => {
	afterEach(() => {
		document.getElementById(UMAMI_SCRIPT_ELEMENT_ID)?.remove();
		delete window[UMAMI_BEFORE_SEND_NAME];
		localStorage.clear();
	});

	function trackerScripts() {
		return document.head.querySelectorAll<HTMLScriptElement>(
			`script[src="${config.scriptUrl}"]`,
		);
	}

	it("adds nothing without usage statistics", () => {
		loadUmami(config, choices({ ...NO_ANALYTICS }));
		expect(trackerScripts()).toHaveLength(0);
		expect(window[UMAMI_BEFORE_SEND_NAME]).toBeUndefined();
	});

	it("adds the tracker once, with the handler in place first", () => {
		loadUmami(config, choices({ performance: false }));
		loadUmami(config, choices({ performance: false }));

		const scripts = trackerScripts();
		expect(scripts).toHaveLength(1);
		const script = scripts[0];
		expect(script.getAttribute("data-website-id")).toBe(config.websiteId);
		expect(script.getAttribute("data-exclude-search")).toBe("true");
		expect(script.getAttribute("data-exclude-hash")).toBe("true");
		expect(script.getAttribute("data-before-send")).toBe(
			UMAMI_BEFORE_SEND_NAME,
		);
		expect(script.hasAttribute("data-performance")).toBe(false);
		expect(script.hasAttribute("data-errors")).toBe(false);
		expect(typeof window[UMAMI_BEFORE_SEND_NAME]).toBe("function");
	});

	it("turns on performance only when that is allowed", () => {
		loadUmami(config, choices());
		expect(trackerScripts()[0].getAttribute("data-performance")).toBe("true");
	});

	it("installs a handler that follows the stored choice", () => {
		savePrivacyChoices(ALL_ANALYTICS);
		loadUmami(config, choices());
		const handler = window[UMAMI_BEFORE_SEND_NAME];
		expect(handler?.("event", pageview)).toEqual(pageview);
		savePrivacyChoices(NO_ANALYTICS);
		expect(handler?.("event", pageview)).toBe(false);
	});
});
