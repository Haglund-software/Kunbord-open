/**
 * The visitor's analytics choices for this browser. Essential storage needs no
 * choice.
 */
export const PRIVACY_CHOICES_KEY = "kunbord_privacy_choices_v1" as const;

/**
 * The information-only cookie notice this replaces. It asked nothing, so its
 * flag is dropped.
 */
export const LEGACY_COOKIE_NOTICE_KEY =
	"kunbord_cookie_notice_dismissed_v1" as const;

/**
 * A link ending in `#privacy-settings` opens the privacy dialog on any page, so
 * the Cookie Policy and support replies can link straight to it.
 */
export const PRIVACY_SETTINGS_HASH = "privacy-settings";

/** Raise when a category is added, so everyone is asked again. */
export const PRIVACY_CHOICES_VERSION = 1;

/** A choice older than this counts as no choice, and the banner asks again. */
export const PRIVACY_CHOICES_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

export interface AnalyticsOptions {
	/** Umami loads at all. The other options count only when this is on. */
	analytics: boolean;
	/** Core Web Vitals (`data-performance`). */
	performance: boolean;
	/** The referring site's address. */
	referrer: boolean;
	/** Screen size and browser language. */
	deviceDetails: boolean;
}

export interface PrivacyChoices extends AnalyticsOptions {
	version: number;
	/** ISO timestamp of when the choice was made. */
	decidedAt: string;
}

export const NO_ANALYTICS: AnalyticsOptions = {
	analytics: false,
	performance: false,
	referrer: false,
	deviceDetails: false,
};

export const ALL_ANALYTICS: AnalyticsOptions = {
	analytics: true,
	performance: true,
	referrer: true,
	deviceDetails: true,
};

/** Sub-options are off whenever usage statistics are off. */
export function normalizeAnalyticsOptions(
	options: AnalyticsOptions,
): AnalyticsOptions {
	const analytics = options.analytics === true;
	return {
		analytics,
		performance: analytics && options.performance === true,
		referrer: analytics && options.referrer === true,
		deviceDetails: analytics && options.deviceDetails === true,
	};
}

/**
 * `null` for no value, bad JSON, another version, or a choice that has expired.
 */
export function parsePrivacyChoices(
	raw: string | null,
	now: number = Date.now(),
): PrivacyChoices | null {
	if (raw === null) return null;

	let value: unknown;
	try {
		value = JSON.parse(raw);
	} catch {
		return null;
	}
	if (typeof value !== "object" || value === null) return null;

	const record = value as Record<string, unknown>;
	if (record.version !== PRIVACY_CHOICES_VERSION) return null;
	if (typeof record.decidedAt !== "string") return null;

	const decidedAt = Date.parse(record.decidedAt);
	if (Number.isNaN(decidedAt)) return null;
	if (now - decidedAt >= PRIVACY_CHOICES_MAX_AGE_MS) return null;

	return {
		version: PRIVACY_CHOICES_VERSION,
		decidedAt: record.decidedAt,
		...normalizeAnalyticsOptions({
			analytics: record.analytics === true,
			performance: record.performance === true,
			referrer: record.referrer === true,
			deviceDetails: record.deviceDetails === true,
		}),
	};
}

function getStorage(): Storage | null {
	if (typeof window === "undefined") return null;
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

export function getPrivacyChoices(
	now: number = Date.now(),
): PrivacyChoices | null {
	const storage = getStorage();
	if (!storage) return null;
	try {
		return parsePrivacyChoices(storage.getItem(PRIVACY_CHOICES_KEY), now);
	} catch {
		return null;
	}
}

/**
 * Saves the choice and returns it. If storage fails, the choice holds for this
 * page only.
 */
export function savePrivacyChoices(
	options: AnalyticsOptions,
	now: Date = new Date(),
): PrivacyChoices {
	const choices: PrivacyChoices = {
		version: PRIVACY_CHOICES_VERSION,
		decidedAt: now.toISOString(),
		...normalizeAnalyticsOptions(options),
	};
	const storage = getStorage();
	if (storage) {
		try {
			storage.setItem(PRIVACY_CHOICES_KEY, JSON.stringify(choices));
		} catch {
			// Private mode or quota: the banner asks again on the next visit.
		}
	}
	return choices;
}

export function removeLegacyCookieNoticeFlag(): void {
	const storage = getStorage();
	if (!storage) return;
	try {
		storage.removeItem(LEGACY_COOKIE_NOTICE_KEY);
	} catch {
		// Nothing to clean up if storage is unavailable.
	}
}
