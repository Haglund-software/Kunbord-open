import { useIsFetching } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useState } from "react";
import { useAllBoardItemsStatus, useItem } from "@/lib/hooks/boardsStore";
import type { Item } from "@/lib/types/item";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";

/**
 * The item an open dialog shows, followed from board to board, so it doesn't
 * matter what happens to the card or table row that opened it. An item that
 * left the boards stays as it last was, so nothing the user typed is lost.
 *
 * While `paused` the item stands still: a save shows up on the boards before
 * the server has answered, and the dialog shouldn't react to its own changes.
 */
export function useLiveItem(opened: Item, paused: boolean) {
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom);
	const live = useItem(opened.id);
	const itemsStatus = useAllBoardItemsStatus();
	const isFetching =
		useIsFetching({ queryKey: queryKeys.boardsAll(workspaceId) }) > 0;

	const [last, setLast] = useState(opened);
	const known = last.id === opened.id ? last : opened;
	const item = paused ? known : (live ?? known);
	if (item !== last) setLast(item);

	// A moved item is on neither board when the one it left is refetched first,
	// and it can be on a board that hasn't loaded.
	const canBeElsewhere =
		isFetching ||
		Object.values(itemsStatus).some((status) => status !== "ready");

	return {
		item,
		/** It is on no board any more, e.g. because someone archived it. */
		isGone: !paused && live === undefined && !canBeElsewhere,
	};
}
