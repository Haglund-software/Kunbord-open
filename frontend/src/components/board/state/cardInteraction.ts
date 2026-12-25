import { useBoardMultiselect, useBoardSettings } from "../BoardSettings";
import { useIsBoardSearchOpen } from "./boardSearch";

/**
 * What a card does under the pointer:
 * - `select`: multiselect is on, so a click selects it.
 * - `paused`: its board's search is open, so drags wait until it closes.
 * - `drag`: it can be dragged.
 * - `static`: read-only, for a user who can't edit items.
 */
export type CardInteraction = "select" | "paused" | "drag" | "static";

interface InteractionState {
	multiselect: boolean;
	searchOpen: boolean;
	canEditItems: boolean;
}

export function cardInteraction({
	multiselect,
	searchOpen,
	canEditItems,
}: InteractionState): CardInteraction {
	if (multiselect) return "select";
	if (searchOpen) return "paused";
	return canEditItems ? "drag" : "static";
}

/**
 * The same for every card on a board, so read it once per board. A board takes
 * dropped cards only while its own can be dragged.
 */
export function useCardInteraction(boardId: string): CardInteraction {
	const { canEditItems } = useBoardSettings();
	const multiselect = useBoardMultiselect();
	const searchOpen = useIsBoardSearchOpen(boardId);
	return cardInteraction({ multiselect, searchOpen, canEditItems });
}
