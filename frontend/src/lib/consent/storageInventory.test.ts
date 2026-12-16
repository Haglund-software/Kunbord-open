import { describe, expect, it } from "vitest";
import { translations } from "@/i18n/translations";
import { PRIVACY_CHOICES_KEY } from "./privacyChoices";
import { ESSENTIAL_COOKIES, ESSENTIAL_LOCAL_STORAGE } from "./storageInventory";

const all = [...ESSENTIAL_LOCAL_STORAGE, ...ESSENTIAL_COOKIES];

describe("storage inventory", () => {
	it("lists Kunbord's own keys by their real names", () => {
		const names = ESSENTIAL_LOCAL_STORAGE.flatMap((item) => item.names);
		expect(names).toContain(PRIVACY_CHOICES_KEY);
		expect(names).toContain("selected-workspace-id");
		expect(names).toContain("isKanbanTableView");
		expect(names).toContain("boardViewMode");
		expect(names).toContain("lastSettingsTab");
		expect(names).toContain("theme");
	});

	it("lists each name once per host", () => {
		const ids = all.flatMap((item) =>
			item.names.map((name) => `${item.host ?? ""}/${name}`),
		);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it("has a purpose and duration in both languages", () => {
		for (const item of all) {
			for (const t of Object.values(translations)) {
				const text = t.common.privacyChoices.storage.items[item.text];
				expect(text.purpose.length).toBeGreaterThan(0);
				expect(text.duration.length).toBeGreaterThan(0);
			}
		}
	});
});
