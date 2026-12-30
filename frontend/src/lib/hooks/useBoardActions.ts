import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { uuidv7 } from "uuidv7";
// Namespaced: this hook's own actions are called moveItems, archiveItem and archiveItems.
import * as archiveApi from "@/api/archive";
import * as itemsApi from "@/api/items";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import type { Board } from "@/lib/types/board";
import type { Item, Priorities } from "@/lib/types/item";
import type { ItemFields, ItemMove } from "@/lib/utils/boardItems";
import {
	findItems,
	insertItemAtHead,
	moveItems as moveBoardItems,
	removeItem,
	removeItems,
	updateItems,
} from "@/lib/utils/boardItems";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import {
	applyBoardsUpdate,
	boardWriteKey,
	invalidateArchivedItems,
	invalidateBoardSummaries,
	markBoardItemsStale,
	readBoards,
	refetchStaleBoardItems,
} from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

interface NewItemFields {
	name: string;
	description: string;
	categoryId: string | null;
	priority: Priorities;
	assigneeUserId: string | null;
}

/** One edit-dialog save: changed fields, plus an optional move to the top of another board. */
interface SaveItemEdits {
	itemId: string;
	name?: string;
	description?: string;
	priority?: Priorities;
	categoryId?: string | null;
	/** When true, apply categoryId. Null clears the category. */
	categoryIdSpecified?: boolean;
	assigneeUserId?: string | null;
	assigneeUserIdSpecified?: boolean;
	/** Another board than the one it is on. */
	moveToBoardId?: string | null;
}

interface BoardWrite {
	/** The boards whose items it changes. */
	boardIds: Array<string>;
	request: () => Promise<unknown>;
}

/** The backend reads a null category as "unchanged" and the empty GUID as "clear". */
const CLEAR_CATEGORY = "00000000-0000-0000-0000-000000000000";

/**
 * Every write to board items, from anywhere in the app shell. Each one updates
 * the cached boards first. Once the last pending write has settled, the boards
 * they changed are refetched, so a failed write rolls back to what the server
 * has.
 */
export function useBoardActions() {
	const queryClient = useQueryClient();
	const locale = useAtomValue(LocaleAtom);
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom) ?? "";
	const t = translations[locale];
	const writeKey = boardWriteKey(workspaceId);

	const write = useMutation({
		mutationKey: writeKey,
		mutationFn: ({ request }: BoardWrite) => request(),
		onSettled: (_data, _error, { boardIds }) => {
			markBoardItemsStale(queryClient, workspaceId, boardIds);
			if (queryClient.isMutating({ mutationKey: writeKey }) > 1) return;
			// Also the boards that changed for others in the meantime.
			refetchStaleBoardItems(queryClient, workspaceId);
			invalidateBoardSummaries(queryClient, workspaceId);
		},
	});

	/**
	 * Applies `update` to the cached boards at once, then sends `request`.
	 * Rejects when the request fails.
	 */
	const run = (
		update: (boards: Array<Board>) => Array<Board>,
		request: () => Promise<unknown>,
	) => {
		const boardIds = applyBoardsUpdate(queryClient, workspaceId, update);
		return write.mutateAsync({ boardIds, request });
	};

	const notifyFailure = (error: unknown, fallback: string) => {
		console.error(fallback, error);
		errorToast(fallback, undefined, locale);
	};

	const notifyArchiveFailure = (error: unknown) => {
		console.error("Failed to archive:", error);
		errorToast(t.item.archiveMenu.errorToast, undefined, locale);
	};

	/**
	 * Resolves true once the item is saved, false when it was not (the failure is toasted). `silent` skips the
	 * success toast, for callers that add several items and confirm them once.
	 */
	const addToBoard = async (
		boardId: string,
		fields: NewItemFields,
		{ silent = false }: { silent?: boolean } = {},
	): Promise<boolean> => {
		if (!workspaceId) return false;
		const newItem: Item = {
			id: uuidv7(),
			boardId,
			name: fields.name,
			description: fields.description,
			categoryId: fields.categoryId,
			assigneeUserId: fields.assigneeUserId,
			colorTag: null,
			previousItem: null,
			priority: fields.priority,
		};
		try {
			await run(
				(boards) => insertItemAtHead(boards, boardId, newItem),
				() =>
					itemsApi.createItem({
						...fields,
						id: newItem.id,
						workspaceId,
						boardId,
					}),
			);
			if (!silent) successToast(t.item.new.toasts.created, fields.name);
			return true;
		} catch (error) {
			notifyFailure(error, t.item.new.toasts.createFailed);
			return false;
		}
	};

	const addToArchive = async (fields: NewItemFields) => {
		if (!workspaceId) return;
		try {
			await archiveApi.createArchivedItem({
				...fields,
				id: uuidv7(),
				workspaceId,
			});
			invalidateArchivedItems(queryClient, workspaceId);
			successToast(t.item.new.archivedToast, fields.name);
		} catch (error) {
			console.error("Failed to create archived item:", error);
			errorToast(t.item.new.toasts.createFailed, undefined, locale);
		}
	};

	/** Moves cards to where they were dropped. */
	const moveItems = async (move: ItemMove) => {
		const boards = readBoards(queryClient, workspaceId) ?? [];
		const targetExists = boards.some((board) => board.id === move.boardId);
		const ids = findItems(boards, move.itemIds).map((item) => item.id);
		if (!targetExists || ids.length === 0) return;

		try {
			await run(
				(current) => moveBoardItems(current, move),
				() =>
					itemsApi.moveItems({
						ids,
						workspaceId,
						targetBoardId: move.boardId,
						afterItemId: move.afterItemId,
					}),
			);
		} catch (error) {
			notifyFailure(error, t.item.multiselect.moveFailed(ids.length));
		}
	};

	/**
	 * Saves the edit dialog in one request. Resolves to whether it was saved. The
	 * item needn't be among the cached boards: while they are refetched it can be
	 * on none of them, and the server knows whether it still exists.
	 */
	const saveItemEdits = async (edits: SaveItemEdits): Promise<boolean> => {
		const { itemId } = edits;
		const fields: ItemFields = {};
		if (edits.name !== undefined) fields.name = edits.name;
		if (edits.description !== undefined) fields.description = edits.description;
		if (edits.priority !== undefined) fields.priority = edits.priority;
		if (edits.categoryIdSpecified) fields.categoryId = edits.categoryId ?? null;
		if (edits.assigneeUserIdSpecified) {
			fields.assigneeUserId = edits.assigneeUserId ?? null;
			fields.assigneeIsFormer = false;
		}
		const destination = edits.moveToBoardId ?? null;
		if (Object.keys(fields).length === 0 && !destination) return true;

		const boards = readBoards(queryClient, workspaceId) ?? [];
		if (destination && !boards.some((board) => board.id === destination)) {
			errorToast("Failed to move item", undefined, locale);
			return false;
		}

		const update = (current: Array<Board>) => {
			const edited = updateItems(current, new Set([itemId]), fields);
			if (!destination) return edited;
			return moveBoardItems(edited, {
				itemIds: new Set([itemId]),
				boardId: destination,
				afterItemId: null,
			});
		};

		try {
			await run(update, () =>
				itemsApi.updateItem({
					id: itemId,
					workspaceId,
					name: edits.name,
					description: edits.description,
					priority: edits.priority,
					categoryId: edits.categoryIdSpecified
						? (edits.categoryId ?? CLEAR_CATEGORY)
						: null,
					assigneeUserId: edits.assigneeUserId,
					assigneeUserIdSpecified: edits.assigneeUserIdSpecified,
					targetBoardId: destination,
				}),
			);
			successToast("Item updated");
			return true;
		} catch (error) {
			notifyFailure(error, "Failed to update item");
			return false;
		}
	};

	const archiveItem = async (boardId: string, itemId: string) => {
		try {
			await run(
				(boards) => removeItem(boards, boardId, itemId),
				() => archiveApi.archiveItem(workspaceId, itemId),
			);
			successToast(t.item.archiveMenu.successToast);
		} catch (error) {
			notifyArchiveFailure(error);
		} finally {
			invalidateArchivedItems(queryClient, workspaceId);
		}
	};

	/** One request for the whole selection: the server archives all of the items or none. */
	const archiveItems = async (itemIds: ReadonlySet<string>) => {
		if (itemIds.size === 0) return;
		try {
			await run(
				(boards) => removeItems(boards, itemIds),
				() => archiveApi.archiveItems(workspaceId, [...itemIds]),
			);
			successToast(t.item.multiselect.archivedCount(itemIds.size));
		} catch (error) {
			notifyArchiveFailure(error);
		} finally {
			invalidateArchivedItems(queryClient, workspaceId);
		}
	};

	const bulkUpdate = async (
		itemIds: ReadonlySet<string>,
		fields: ItemFields,
		request: () => Promise<unknown>,
		failure: string,
	) => {
		if (itemIds.size === 0) return;
		try {
			await run((boards) => updateItems(boards, itemIds, fields), request);
			successToast(t.item.multiselect.itemsUpdated(itemIds.size));
		} catch (error) {
			notifyFailure(error, failure);
		}
	};

	const bulkChangePriority = (
		itemIds: ReadonlySet<string>,
		priority: Priorities,
	) =>
		bulkUpdate(
			itemIds,
			{ priority },
			() => itemsApi.setItemsPriority([...itemIds], priority, workspaceId),
			"Failed to update priorities",
		);

	const bulkChangeCategory = (
		itemIds: ReadonlySet<string>,
		categoryId: string | null,
	) =>
		bulkUpdate(
			itemIds,
			{ categoryId },
			() => itemsApi.setItemsCategory([...itemIds], categoryId, workspaceId),
			"Failed to update categories",
		);

	/** No bulk endpoint yet: patches the items one by one. */
	const bulkChangeAssignee = (
		itemIds: ReadonlySet<string>,
		assigneeUserId: string | null,
	) =>
		bulkUpdate(
			itemIds,
			{ assigneeUserId, assigneeIsFormer: false },
			async () => {
				for (const id of itemIds) {
					await itemsApi.updateItem({
						id,
						workspaceId,
						categoryId: null,
						assigneeUserId,
						assigneeUserIdSpecified: true,
					});
				}
			},
			t.item.assignee.updateFailed,
		);

	return {
		addToBoard,
		addToArchive,
		moveItems,
		saveItemEdits,
		archiveItem,
		archiveItems,
		bulkChangePriority,
		bulkChangeCategory,
		bulkChangeAssignee,
	};
}
