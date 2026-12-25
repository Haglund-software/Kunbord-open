import type { IBoardTemplates } from "@/i18n/ITranslations";
import { BoardTemplateId } from "@/lib/types/board";

/** The colours the backend gives a template's boards (DefaultColors.cs). */
const GRAY = "#7f8c8d";
const ORANGE = "#e67e22";
const BLUE = "#3498db";
const GREEN = "#2ecc71";

export interface TemplateColumn {
	name: string;
	color: string;
}

export interface BoardTemplate {
	id: BoardTemplateId;
	title: string;
	blurb: string;
	detail: string;
	helpAria: string;
	columns: Array<TemplateColumn>;
}

/** The templates to choose from, in the language of `t`. */
export function boardTemplates(t: IBoardTemplates): Array<BoardTemplate> {
	const { boardNames: threeNames, ...three } = t.threeColumn;
	const { boardNames: fourNames, ...four } = t.fourColumn;

	return [
		{
			...three,
			id: BoardTemplateId.three,
			columns: [
				{ name: threeNames[0], color: GRAY },
				{ name: threeNames[1], color: ORANGE },
				{ name: threeNames[2], color: GREEN },
			],
		},
		{
			...four,
			id: BoardTemplateId.four,
			columns: [
				{ name: fourNames[0], color: GRAY },
				{ name: fourNames[1], color: ORANGE },
				{ name: fourNames[2], color: BLUE },
				{ name: fourNames[3], color: GREEN },
			],
		},
	];
}
