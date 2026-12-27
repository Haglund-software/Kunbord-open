import { describe, expect, it } from "vitest";
import { textMatcher } from "./textMatcher";

describe("textMatcher", () => {
	it("finds the query in any of the texts, ignoring case and outer spaces", () => {
		const matches = textMatcher("  Ærlig ", "no");
		expect(matches?.(["Kort", "en ÆRLIG tekst"])).toBe(true);
		expect(matches?.(["Kort", "tekst"])).toBe(false);
	});

	it("has nothing to look for in an empty query", () => {
		expect(textMatcher("", "en")).toBeNull();
		expect(textMatcher("   ", "en")).toBeNull();
	});
});
