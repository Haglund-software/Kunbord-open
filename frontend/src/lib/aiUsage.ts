import { isHTTPError } from "ky";
import { intlLocale } from "@/i18n/intlLocale";

/** 429: the workspace owner's tokens for the month are used up. */
export const AI_QUOTA_EXCEEDED_CODE = "ai_quota_exceeded";

/** 429: the caller used the share of the pool the owner gave them. */
export const AI_MEMBER_CAP_REACHED_CODE = "ai_member_cap_reached";

/** 429: more than the per-user requests a minute. */
export const AI_RATE_LIMITED_CODE = "ai_rate_limited";

/** 403: the workspace has AI text suggestions turned off. */
export const AI_DISABLED_CODE = "ai_text_suggestions_disabled";

/** 403: AI is turned off for the whole Kunbord. */
export const AI_INSTANCE_DISABLED_CODE = "ai_instance_disabled";

/** 403: the caller may not use AI, in any workspace. */
export const AI_NOT_PERMITTED_CODE = "ai_not_permitted";

/**
 * The `userId` of the owner's row that combines collaborators who deleted their accounts
 * (`AiUsageCounter.DeletedAccountsActorId` in the backend).
 */
export const AI_DELETED_ACCOUNTS_USER_ID =
	"00000000-0000-0000-0000-000000000000";

/**
 * Monthly AI token limits an owner or admin can give a member in a workspace; no limit is Unlimited. Mirrors
 * `AiLimitPresets.Values` in the backend, which refuses anything else.
 */
export const AI_LIMIT_PRESETS = [
	5_000, 10_000, 20_000, 50_000, 100_000,
] as const;

/** At or above this share of the pool the meter warns. */
const LOW_TOKENS_PERCENT = 80;

export type AiUsageLevel = "available" | "low" | "exhausted";

/** How much of the pool is left. A pool with no limit (null) is always available. */
export function aiUsageLevel(used: number, limit: number | null): AiUsageLevel {
	if (limit === null) return "available";
	if (limit <= 0 || used >= limit) return "exhausted";
	if ((used / limit) * 100 >= LOW_TOKENS_PERCENT) return "low";
	return "available";
}

/**
 * Percent of the pool used, clamped to 0–100. Rounded down, so the meter never reads 100% while
 * tokens are left. Null for a pool with no limit, which has no share to show.
 */
export function aiUsagePercent(
	used: number,
	limit: number | null,
): number | null {
	if (limit === null) return null;
	if (limit <= 0) return 100;
	return Math.min(100, Math.max(0, Math.floor((used / limit) * 100)));
}

/**
 * When the month's usage resets: the first day of the month after `periodStart` (yyyy-mm-dd), at
 * midnight UTC. Without a period start, the next reset after `now`.
 */
export function aiUsageResetDate(
	periodStart?: string,
	now: Date = new Date(),
): Date {
	const match = periodStart
		? /^(\d{4})-(\d{2})-\d{2}$/.exec(periodStart)
		: null;
	const year = match ? Number(match[1]) : now.getUTCFullYear();
	const monthIndex = match ? Number(match[2]) - 1 : now.getUTCMonth();
	// Date.UTC rolls month 12 over into January of the next year.
	return new Date(Date.UTC(year, monthIndex + 1, 1));
}

/** The reset date as the backend counts it, in UTC, so it never shows as the last day of the month. */
export function formatAiResetDate(date: Date, locale: string): string {
	return new Intl.DateTimeFormat(intlLocale(locale), {
		year: "numeric",
		month: "long",
		day: "numeric",
		timeZone: "UTC",
	}).format(date);
}

export function formatTokenCount(tokens: number, locale: string): string {
	return new Intl.NumberFormat(intlLocale(locale)).format(tokens);
}

/**
 * The `code` of a 403 or 429 AI error body, or "" for anything else. ky has usually read the body into `data`
 * already, and a body that has been read cannot be cloned.
 */
export async function readAiErrorCode(error: unknown): Promise<string> {
	if (!isHTTPError(error)) return "";
	const status = error.response.status;
	if (status !== 403 && status !== 429) return "";
	let data: unknown = error.data;
	if (data === undefined) {
		try {
			data = await error.response.clone().json();
		} catch {
			return "";
		}
	}
	if (typeof data !== "object" || data === null || !("code" in data)) {
		return "";
	}
	return typeof data.code === "string" ? data.code : "";
}
