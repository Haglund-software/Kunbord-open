import { useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { clearSelectionAtom } from "@/utils/jotai/Multiselect";
import {
	closeItemMenuOverlay,
	ItemMenuOverlayViewport,
} from "../item/ItemMenu";

/** Board-scoped overlays. Settings viewport lives on the app layout. */
export function BoardOverlayViewports() {
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const clearSelection = useSetAtom(clearSelectionAtom);

	// biome-ignore lint/correctness/useExhaustiveDependencies: close the item menu and drop the selection whenever the workspace changes.
	useEffect(() => {
		void closeItemMenuOverlay();
		clearSelection();
	}, [workspaceId, clearSelection]);

	return <ItemMenuOverlayViewport />;
}
