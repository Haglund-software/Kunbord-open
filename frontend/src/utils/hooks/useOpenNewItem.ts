import { useSetAtom } from "jotai";
import { newItemRequestAtom } from "@/utils/jotai/NewItemRequest";

let nextRequestId = 0;

/** Opens the app-level new-item dialog, optionally pre-selecting a board. */
export function useOpenNewItem() {
	const setRequest = useSetAtom(newItemRequestAtom);
	return (boardId: string | null = null) => {
		nextRequestId += 1;
		setRequest({ id: nextRequestId, boardId });
	};
}
