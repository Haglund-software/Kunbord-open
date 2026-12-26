import { CardDensity } from "@/lib/types/workspaceSettings";

// How a card looks at rest, shared with the example cards in Settings › Manage
// boards, so the preview there can't drift from the real cards.

/** A card's margins and padding. */
export const CARD_DENSITY_STYLES = {
	[CardDensity.Compact]: { mb: "1px", mt: 0, p: 2 },
	[CardDensity.Default]: { mb: 0.5, mt: 0, p: 3 },
	[CardDensity.Comfortable]: { mb: 0.5, mt: 0, p: 4 },
};

/** The list around a board's cards. */
export const LIST_DENSITY_STYLES = {
	[CardDensity.Compact]: { p: 0, me: -2, ms: -2 },
	[CardDensity.Default]: { p: 0.5, me: -1, ms: -1 },
	[CardDensity.Comfortable]: { p: 2, me: 0, ms: 0 },
};

/** A card's background while it isn't dragged or hovered. */
export function restingCardBg(boardColor: string, striped: boolean): string {
	return `color-mix(in srgb, ${boardColor} ${striped ? 12 : 6}%, var(--chakra-colors-bg))`;
}
