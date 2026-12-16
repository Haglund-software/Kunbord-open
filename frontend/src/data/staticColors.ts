// Keep staticColor.json in sync with the production Colors table (Id, Name, HexCode).

import type { BoardColor } from "@/lib/types/board";
import staticColors from "./staticColor.json";
import staticColorsDEV from "./staticColorDEV.json";

const colors = (
	import.meta.env.DEV ? staticColorsDEV : staticColors
) as Array<BoardColor>;

// Light initials only where they beat near-black. In light mode `fg.inverted`
// is near-white and `fg` is near-black; those tokens swap in dark mode.
const INVERTED_FOREGROUND = new Set([
	"#7f2bcf", // Purple — 6.39:1 light text, 2.98:1 dark text
	"#cc2e8a", // Magenta — 4.65:1 light text, 4.10:1 dark text
]);

for (const color of colors) {
	color.fontColor = INVERTED_FOREGROUND.has(color.hexCode.toLowerCase())
		? "fg.inverted"
		: "fg";
}

export const STATIC_BOARD_COLORS = colors;
