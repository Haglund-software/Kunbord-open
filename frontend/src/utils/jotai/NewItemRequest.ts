import { atom } from "jotai";

/**
 * Request to open the new-item dialog. `boardId` pre-selects that board; without
 * it the first board with room is used. `id` makes repeat requests distinct.
 */
export interface NewItemRequest {
	id: number;
	boardId: string | null;
}

export const newItemRequestAtom = atom<NewItemRequest | null>(null);
