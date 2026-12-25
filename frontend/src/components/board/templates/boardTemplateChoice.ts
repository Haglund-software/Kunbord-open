import type { Locale } from "@/i18n/translations";
import type { BoardTemplateId } from "@/lib/types/board";

export interface WorkspaceSetup {
	name: string;
	aiEnabled: boolean;
}

export interface BoardTemplateChoice {
	templateId: BoardTemplateId;
	/** Language of the board names, and the account language to save. */
	locale: Locale;
	/**
	 * Left out when the setup choices are hidden: the workspace keeps its name
	 * and AI setting.
	 */
	setup?: WorkspaceSetup;
}
