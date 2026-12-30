import { useBoardMultiselect, useBoardSettings } from "../BoardSettings";

/**
 * What a card does under the pointer:
 * - `select`: multiselect is on, so a click selects it. It can be dragged too,
 *   along with the other selected cards when it is one of them.
 * - `drag`: it can be dragged.
 * - `static`: read-only, for a user who can't edit items.
 */
export type CardInteraction = "select" | "drag" | "static";

/**
 * The same for every card, so read it once per board. Boards take dropped
 * cards unless the cards are static.
 */
export function useCardInteraction(): CardInteraction {
	const { canEditItems } = useBoardSettings();
	const multiselect = useBoardMultiselect();
	if (multiselect) return "select";
	return canEditItems ? "drag" : "static";
}
