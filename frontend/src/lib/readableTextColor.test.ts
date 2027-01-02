import { describe, expect, it } from "vitest";
import staticColors from "@/data/staticColor.json";
import staticColorsDEV from "@/data/staticColorDEV.json";
import { en } from "@/i18n/english";
import { readableTextColor } from "./readableTextColor";

describe("readableTextColor", () => {
	it("puts dark text on light colours and light text on dark ones", () => {
		expect(readableTextColor("#ffffff")).toBe("black");
		expect(readableTextColor("#FACC15")).toBe("black");
		expect(readableTextColor("#000000")).toBe("gray.50");
		expect(readableTextColor("#7F2BCF")).toBe("gray.50");
	});

	it("gives light text only to the palette's dark colours", () => {
		const light = staticColors
			.filter((c) => readableTextColor(c.hexCode) === "gray.50")
			.map((c) => c.name);
		expect(light).toEqual([
			"Brown",
			"Cobalt",
			"Crimson",
			"Forest",
			"Magenta",
			"Purple",
		]);
	});
});

describe("the palette", () => {
	const byId = (colors: typeof staticColors) =>
		[...colors].sort((a, b) => a.id.localeCompare(b.id));

	it("is the same in development and production", () => {
		expect(byId(staticColorsDEV)).toEqual(byId(staticColors));
	});

	it("has a translated name for every colour", () => {
		expect(Object.keys(en.common.colorNames).sort()).toEqual(
			staticColors.map((c) => c.name).sort(),
		);
	});
});
