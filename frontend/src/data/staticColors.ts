// Keep both files in sync with the production Colors table (Id, Name, HexCode), which the backend fills from
// DefaultColors.cs. A new colour also needs its name in `ColorName` and the translations.

import type { BoardColor } from "@/lib/types/board";
import staticColors from "./staticColor.json";
import staticColorsDEV from "./staticColorDEV.json";

export const STATIC_BOARD_COLORS: Array<BoardColor> = import.meta.env.DEV
	? staticColorsDEV
	: staticColors;
