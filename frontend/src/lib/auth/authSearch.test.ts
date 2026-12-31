import { describe, expect, it } from "vitest";
import { validateEmailLinkSearch, validateLanguageSearch } from "./authSearch";

describe("validateEmailLinkSearch", () => {
	it.each(["en", "no"])("keeps the link's language %s", (language) => {
		expect(
			validateEmailLinkSearch({ userId: "1", code: "abc", language }),
		).toEqual({ userId: "1", code: "abc", language });
	});

	it.each([undefined, "", "NO", "sv", 1])(
		"drops the language %s, and keeps the rest of the link",
		(language) => {
			expect(
				validateEmailLinkSearch({ userId: "1", code: "abc", language }),
			).toEqual({ userId: "1", code: "abc" });
		},
	);
});

describe("validateLanguageSearch", () => {
	it("keeps only a language the app has", () => {
		expect(validateLanguageSearch({ language: "no", userId: "1" })).toEqual({
			language: "no",
		});
	});

	it("overrides a language the app doesn't have, which the router would otherwise pass on", () => {
		expect(validateLanguageSearch({ language: "sv" })).toStrictEqual({
			language: undefined,
		});
	});
});
