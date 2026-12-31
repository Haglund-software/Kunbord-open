// @vitest-environment jsdom

import { createStore } from "jotai";
import { beforeEach, describe, expect, it } from "vitest";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { applyEmailLinkLanguage } from "./emailLinkLanguage";

beforeEach(() => {
	document.documentElement.lang = "en";
});

describe("applyEmailLinkLanguage", () => {
	it("shows the page in the email's language", () => {
		const store = createStore();

		applyEmailLinkLanguage({ store }, { language: "no" });

		expect(store.get(LocaleAtom)).toBe("no");
		expect(document.documentElement.lang).toBe("no");
	});

	it("leaves the language alone when the link has none", () => {
		const store = createStore();
		store.set(LocaleAtom, "no");
		document.documentElement.lang = "no";

		applyEmailLinkLanguage({ store }, {});

		expect(store.get(LocaleAtom)).toBe("no");
		expect(document.documentElement.lang).toBe("no");
	});
});
