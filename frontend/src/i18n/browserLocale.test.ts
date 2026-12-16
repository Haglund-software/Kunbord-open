import { describe, expect, it } from "vitest";
import { browserLocale } from "@/i18n/browserLocale";

describe("browserLocale", () => {
	it.each([["nb-NO"], ["nb"], ["nn-NO"], ["no"], ["NB-no"]])(
		"reads %s as Norwegian",
		(tag) => {
			expect(browserLocale([tag])).toBe("no");
		},
	);

	it.each([["en"], ["en-GB"], ["en-US"]])("reads %s as English", (tag) => {
		expect(browserLocale([tag])).toBe("en");
	});

	it("takes the first supported language in preference order", () => {
		expect(browserLocale(["en-US", "nb-NO"])).toBe("en");
		expect(browserLocale(["sv-SE", "nb-NO", "en"])).toBe("no");
	});

	it("is null when no preferred language is supported", () => {
		expect(browserLocale(["sv-SE", "de"])).toBeNull();
		expect(browserLocale([])).toBeNull();
	});
});
