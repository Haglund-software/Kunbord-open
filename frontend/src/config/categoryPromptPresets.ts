export const CATEGORY_PROMPT_PRESETS = [
	{
		id: "software",
		prompt: "typical software project categories",
	},
	{
		id: "marketing",
		prompt: "marketing campaign task categories",
	},
	{
		id: "personal",
		prompt: "personal productivity and life admin categories",
	},
] as const;

export type CategoryPromptPresetId =
	(typeof CATEGORY_PROMPT_PRESETS)[number]["id"];
