import ky, { HTTPError } from "ky";
import { describe, expect, it } from "vitest";
import {
	aiUsageLevel,
	aiUsagePercent,
	aiUsageResetDate,
	formatAiResetDate,
	formatTokenCount,
	readAiErrorCode,
} from "@/lib/aiUsage";

describe("aiUsageLevel", () => {
	it("is available below 80% of the pool", () => {
		expect(aiUsageLevel(0, 100_000)).toBe("available");
		expect(aiUsageLevel(79_999, 100_000)).toBe("available");
	});

	it("is low from 80% until the pool is used up", () => {
		expect(aiUsageLevel(80_000, 100_000)).toBe("low");
		expect(aiUsageLevel(99_999, 100_000)).toBe("low");
	});

	it("is exhausted at or past the limit, and with no pool at all", () => {
		expect(aiUsageLevel(100_000, 100_000)).toBe("exhausted");
		expect(aiUsageLevel(100_350, 100_000)).toBe("exhausted");
		expect(aiUsageLevel(0, 0)).toBe("exhausted");
	});

	it("is always available when the pool has no limit", () => {
		expect(aiUsageLevel(0, null)).toBe("available");
		expect(aiUsageLevel(5_000_000_000, null)).toBe("available");
	});
});

describe("aiUsagePercent", () => {
	it("rounds down so tokens left never read as 100%", () => {
		expect(aiUsagePercent(99_999, 100_000)).toBe(99);
		expect(aiUsagePercent(33_333, 100_000)).toBe(33);
	});

	it("clamps to 0–100", () => {
		// A failed call is charged after the check, so a pool can end up past its limit.
		expect(aiUsagePercent(120_000, 100_000)).toBe(100);
		expect(aiUsagePercent(-5, 100)).toBe(0);
		expect(aiUsagePercent(0, 0)).toBe(100);
	});

	it("is null when the pool has no limit", () => {
		expect(aiUsagePercent(0, null)).toBeNull();
		expect(aiUsagePercent(5_000_000_000, null)).toBeNull();
	});
});

describe("aiUsageResetDate", () => {
	it("is the first of the month after the period start, in UTC", () => {
		expect(aiUsageResetDate("2026-11-01").toISOString()).toBe(
			"2026-12-01T00:00:00.000Z",
		);
	});

	it("rolls December over into January", () => {
		expect(aiUsageResetDate("2026-12-01").toISOString()).toBe(
			"2027-01-01T00:00:00.000Z",
		);
	});

	it("counts from the current UTC month without a period start", () => {
		const now = new Date("2026-11-30T23:30:00.000Z");
		expect(aiUsageResetDate(undefined, now).toISOString()).toBe(
			"2026-12-01T00:00:00.000Z",
		);
	});
});

describe("formatAiResetDate", () => {
	it("shows the UTC day whatever the viewer's time zone", () => {
		const reset = new Date("2026-12-01T00:00:00.000Z");
		expect(formatAiResetDate(reset, "en")).toBe("1 December 2026");
		expect(formatAiResetDate(reset, "no")).toBe("1. desember 2026");
	});
});

describe("formatTokenCount", () => {
	it("groups digits for the locale", () => {
		expect(formatTokenCount(1_000_000, "en")).toBe("1,000,000");
		// Norwegian groups with a non-breaking space.
		expect(formatTokenCount(1_000_000, "no").replace(/\s/g, " ")).toBe(
			"1 000 000",
		);
	});
});

function httpError(status: number, body: unknown) {
	const request = new Request("https://api.test/x");
	const response = new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
	return new HTTPError(response, request, {} as never);
}

describe("readAiErrorCode", () => {
	it("reads the code from a refused request, whose body ky has already read", async () => {
		const refused = await ky
			.post("https://api.test/x", {
				retry: 0,
				fetch: async () =>
					Response.json(
						{ error: "x", code: "ai_not_permitted" },
						{ status: 403 },
					),
			})
			.catch((error: unknown) => error);

		expect(await readAiErrorCode(refused)).toBe("ai_not_permitted");
	});

	it("reads the code from 429 and 403 bodies and leaves the body readable", async () => {
		const quota = httpError(429, { error: "x", code: "ai_quota_exceeded" });
		expect(await readAiErrorCode(quota)).toBe("ai_quota_exceeded");
		await expect(quota.response.json()).resolves.toEqual({
			error: "x",
			code: "ai_quota_exceeded",
		});
		expect(
			await readAiErrorCode(
				httpError(403, { code: "ai_text_suggestions_disabled" }),
			),
		).toBe("ai_text_suggestions_disabled");
	});

	it("ignores other statuses, bodies without a code and non-HTTP errors", async () => {
		expect(
			await readAiErrorCode(httpError(502, { code: "ai_quota_exceeded" })),
		).toBe("");
		expect(await readAiErrorCode(httpError(429, { error: "x" }))).toBe("");
		expect(await readAiErrorCode(new Error("network"))).toBe("");
	});
});
