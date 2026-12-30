import { CardDensity } from "@/lib/types/workspaceSettings";

// How a card looks at rest, shared with the example cards in Settings › Manage
// boards, so the preview there can't drift from the real cards.

/** A card's margins and padding. */
export const CARD_DENSITY_STYLES = {
	[CardDensity.Compact]: { mb: "1px", mt: 0, p: "0.5rem 0.25rem" },
	[CardDensity.Default]: { mb: 0.5, mt: 0, p: 3 },
	[CardDensity.Comfortable]: { mb: 0.5, mt: 0, p: 4 },
};

/** The list around a board's cards. */
export const LIST_DENSITY_STYLES = {
	[CardDensity.Compact]: { p: 0 },
	[CardDensity.Default]: { p: 0.5 },
	[CardDensity.Comfortable]: { p: 2 },
};

/**
 * How far that list reaches into the column's padding (KanbanColumn).
 *
 * For a box around the list, never the list itself: @hello-pangea/dnd takes a
 * list's margin box as the area its cards are visible in. With a negative margin
 * the cards stick out of it, and the arrow keys can't move a card to a board that
 * has any.
 *
 * No further than that padding, or the lists of two boards overlap. Where boards
 * scroll sideways, a card let go near the edge then lands on the board past it.
 */
export const LIST_DENSITY_OUTSETS = {
	[CardDensity.Compact]: { mx: -1 },
	[CardDensity.Default]: { mx: -1 },
	[CardDensity.Comfortable]: { mx: 0 },
};

/** A card's background while it isn't dragged or hovered. */
export function restingCardBg(boardColor: string, striped: boolean): string {
	return `color-mix(in srgb, ${boardColor} ${striped ? 12 : 6}%, var(--chakra-colors-bg))`;
}
