/** Size of the buttons above a column's cards. */
export const COLUMN_BUTTON_SIZE = { mdDown: "sm", md: "md", xl: "lg" } as const;

/** Tints a button in the board's colour while what it turns on is on. */
export function activeButtonTint(isActive: boolean, boardColor: string) {
	if (!isActive || boardColor === "") return {};
	return {
		borderColor: boardColor,
		color: boardColor,
		bg: `${boardColor}15`,
	};
}
