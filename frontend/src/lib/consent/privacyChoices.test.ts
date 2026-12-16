/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import {
	ALL_ANALYTICS,
	getPrivacyChoices,
	LEGACY_COOKIE_NOTICE_KEY,
	NO_ANALYTICS,
	PRIVACY_CHOICES_KEY,
	PRIVACY_CHOICES_MAX_AGE_MS,
	PRIVACY_CHOICES_VERSION,
	parsePrivacyChoices,
	removeLegacyCookieNoticeFlag,
	savePrivacyChoices,
} from "./privacyChoices";

const decidedAt = "2026-01-01T00:00:00.000Z";
const decidedAtMs = Date.parse(decidedAt);

function stored(overrides: Record<string, unknown> = {}): string {
	return JSON.stringify({
		version: PRIVACY_CHOICES_VERSION,
		decidedAt,
		...ALL_ANALYTICS,
		...overrides,
	});
}

describe("parsePrivacyChoices", () => {
	it("is null when nothing is saved", () => {
		expect(parsePrivacyChoices(null, decidedAtMs)).toBeNull();
	});

	it("is null for bad JSON or a value that is not an object", () => {
		expect(parsePrivacyChoices("{not json", decidedAtMs)).toBeNull();
		expect(parsePrivacyChoices("1", decidedAtMs)).toBeNull();
		expect(parsePrivacyChoices("null", decidedAtMs)).toBeNull();
	});

	it("is null for another version", () => {
		expect(parsePrivacyChoices(stored({ version: 0 }), decidedAtMs)).toBeNull();
		expect(
			parsePrivacyChoices(
				stored({ version: PRIVACY_CHOICES_VERSION + 1 }),
				decidedAtMs,
			),
		).toBeNull();
	});

	it("is null without a valid decidedAt", () => {
		expect(
			parsePrivacyChoices(stored({ decidedAt: undefined }), decidedAtMs),
		).toBeNull();
		expect(
			parsePrivacyChoices(stored({ decidedAt: "yesterday" }), decidedAtMs),
		).toBeNull();
	});

	it("expires after 12 months, but not just before", () => {
		const justBefore = decidedAtMs + PRIVACY_CHOICES_MAX_AGE_MS - 1;
		const atExpiry = decidedAtMs + PRIVACY_CHOICES_MAX_AGE_MS;
		expect(parsePrivacyChoices(stored(), justBefore)).not.toBeNull();
		expect(parsePrivacyChoices(stored(), atExpiry)).toBeNull();
	});

	it("turns sub-options off when usage statistics are off", () => {
		expect(
			parsePrivacyChoices(stored({ analytics: false }), decidedAtMs),
		).toEqual({
			version: PRIVACY_CHOICES_VERSION,
			decidedAt,
			...NO_ANALYTICS,
		});
	});

	it("treats anything but true as off", () => {
		expect(
			parsePrivacyChoices(
				stored({ performance: "yes", referrer: 1, deviceDetails: null }),
				decidedAtMs,
			),
		).toMatchObject({
			analytics: true,
			performance: false,
			referrer: false,
			deviceDetails: false,
		});
	});
});

describe("privacy choice storage", () => {
	afterEach(() => {
		localStorage.clear();
	});

	it("reads back what was saved", () => {
		const now = new Date(decidedAt);
		const saved = savePrivacyChoices(
			{ ...NO_ANALYTICS, analytics: true, referrer: true },
			now,
		);
		expect(saved).toEqual({
			version: PRIVACY_CHOICES_VERSION,
			decidedAt,
			analytics: true,
			performance: false,
			referrer: true,
			deviceDetails: false,
		});
		expect(getPrivacyChoices(decidedAtMs)).toEqual(saved);
	});

	it("saves allow all with every option on", () => {
		savePrivacyChoices(ALL_ANALYTICS, new Date(decidedAt));
		expect(getPrivacyChoices(decidedAtMs)).toMatchObject(ALL_ANALYTICS);
	});

	it("saves decline with every option off, and counts it as a choice", () => {
		savePrivacyChoices(NO_ANALYTICS, new Date(decidedAt));
		expect(getPrivacyChoices(decidedAtMs)).toMatchObject(NO_ANALYTICS);
	});

	it("never saves sub-options without usage statistics", () => {
		savePrivacyChoices(
			{ ...ALL_ANALYTICS, analytics: false },
			new Date(decidedAt),
		);
		expect(
			JSON.parse(localStorage.getItem(PRIVACY_CHOICES_KEY) ?? "{}"),
		).toMatchObject(NO_ANALYTICS);
	});

	it("removes the old cookie notice flag", () => {
		localStorage.setItem(LEGACY_COOKIE_NOTICE_KEY, "1");
		removeLegacyCookieNoticeFlag();
		expect(localStorage.getItem(LEGACY_COOKIE_NOTICE_KEY)).toBeNull();
	});
});
