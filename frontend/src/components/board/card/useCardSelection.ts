import { useSetAtom } from "jotai";
import {
	toggleItemSelectionAtom,
	useIsItemSelected,
} from "@/utils/jotai/Multiselect";
import { useBoardMultiselect } from "../BoardSettings";
import type { CardSelection } from "./KanbanCardContent";

/** A card's check box, for the card in the list and its drag preview alike. */
export function useCardSelection(itemId: string): CardSelection | undefined {
	const multiselect = useBoardMultiselect();
	const isChecked = useIsItemSelected(itemId);
	const toggleSelection = useSetAtom(toggleItemSelectionAtom);
	if (!multiselect) return undefined;
	return { isChecked, toggle: () => toggleSelection(itemId) };
}
