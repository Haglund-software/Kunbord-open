import { useQuery } from "@tanstack/react-query";
import { useAtom, useAtomValue } from "jotai";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import { useBoards } from "@/lib/hooks/boardsStore";
import { useBoardActions } from "@/lib/hooks/useBoardActions";
import {
	ARCHIVE_DESTINATION,
	buildNewItemDestinations,
	resolveDefaultDestination,
} from "@/lib/newItemDestinations";
import type { Category } from "@/lib/types/category";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { categoriesQuery } from "@/queries";
import { useWorkspaceItemAccess } from "@/utils/hooks/useWorkspaceItemAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";
import type { NewItemRequest } from "@/utils/jotai/NewItemRequest";
import { newItemRequestAtom } from "@/utils/jotai/NewItemRequest";
import type { NewItemValues } from "./NewItemOverlay";
import {
	closeNewItemOverlay,
	NewItemOverlayViewport,
	openNewItemOverlay,
	updateNewItemOverlay,
} from "./NewItemOverlay";

const NO_CATEGORIES: Array<Category> = [];

/**
 * App-level owner of the new-item dialog, so it opens from a column, the table
 * view or the mobile dock, on the board and archive views alike. Triggers ask for
 * it with `useOpenNewItem`.
 */
export function NewItemDialogHost() {
	const [request, setRequest] = useAtom(newItemRequestAtom);
	const boards = useBoards();
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const locale = useAtomValue(LocaleAtom);
	const { isSignedIn } = useAuth();
	const { canEditItems, canDeleteItems } = useWorkspaceItemAccess();
	const { addToBoard, addToArchive } = useBoardActions();
	const { data: categories = NO_CATEGORIES } = useQuery(
		categoriesQuery(workspaceId ?? null, isSignedIn === true),
	);

	const [isMultiCreate, setIsMultiCreate] = useState(false);
	const [isOpen, setIsOpen] = useState(false);
	const hintBoardId = useRef<string | null>(null);

	const destinations = useMemo(
		() =>
			buildNewItemDestinations({
				boards,
				canAddToBoards: canEditItems,
				canAddToArchive: canDeleteItems,
				archiveLabel: translations[locale].item.new.archiveDestination,
			}),
		[boards, canEditItems, canDeleteItems, locale],
	);

	const onCreate = (destination: string, values: NewItemValues) => {
		if (destination === ARCHIVE_DESTINATION) void addToArchive(values);
		else void addToBoard(destination, values);
	};

	const onAddDraft = (
		boardId: string,
		values: NewItemValues,
		silent: boolean,
	) => addToBoard(boardId, values, { silent });

	const dialogProps = () => ({
		destinations,
		defaultDestination: resolveDefaultDestination(
			destinations,
			hintBoardId.current,
		),
		onCreate,
		onAddDraft,
		setIsMultiCreate,
		isMultiCreate,
		selectedCategoryId: null,
		categories,
		onDialogClose: () => setIsOpen(false),
	});

	// Only a new request should open the dialog, so this runs when `request` changes.
	const openForRequest = useEffectEvent((next: NewItemRequest | null) => {
		if (!next) return;
		setRequest(null);
		if (isOpen || destinations.length === 0) return;
		hintBoardId.current = next.boardId;
		setIsOpen(true);
		void openNewItemOverlay(dialogProps());
	});

	useEffect(() => {
		openForRequest(request);
	}, [request]);

	const syncOpenOverlay = useEffectEvent(() => {
		if (isOpen) updateNewItemOverlay(dialogProps());
	});

	// Keep the open dialog in step with live board and category changes.
	// biome-ignore lint/correctness/useExhaustiveDependencies: these are the changes to push into the open dialog; syncOpenOverlay reads them itself.
	useEffect(() => {
		syncOpenOverlay();
	}, [isOpen, destinations, categories, isMultiCreate]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: close the dialog whenever the workspace changes.
	useEffect(() => {
		void closeNewItemOverlay();
	}, [workspaceId]);

	return <NewItemOverlayViewport />;
}
