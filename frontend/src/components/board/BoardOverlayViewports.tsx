import { useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { clearSelectionAtom } from "@/utils/jotai/Multiselect";
import {
	closeItemMenuOverlay,
	ItemMenuOverlayViewport,
} from "../item/ItemMenu";
import { dropOldSearchAtom } from "./state/boardSearch";

/** Board-scoped overlays. Settings viewport lives on the app layout. */
export function BoardOverlayViewports() {
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const clearSelection = useSetAtom(clearSelectionAtom);
	const dropOldSearch = useSetAtom(dropOldSearchAtom);

	// biome-ignore lint/correctness/useExhaustiveDependencies: close the item menu and drop the selection and the search whenever the workspace changes.
	useEffect(() => {
		void closeItemMenuOverlay();
		clearSelection();
		dropOldSearch();
	}, [workspaceId, clearSelection, dropOldSearch]);

	return <ItemMenuOverlayViewport />;
}
