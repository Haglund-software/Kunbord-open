import type { Item, Priorities } from "@/lib/types/item";
import { api } from "./client";

interface CreateItemRequest {
	/** Picked by the client, so a retry returns the same item instead of adding another. */
	id?: string;
	workspaceId: string;
	boardId: string;
	name: string;
	description: string;
	priority: Priorities;
	categoryId: string | null;
	assigneeUserId?: string | null;
}

export const createItem = ({
	id,
	workspaceId,
	boardId,
	name,
	description,
	priority,
	categoryId,
	assigneeUserId,
}: CreateItemRequest) =>
	api
		.post("api/item", {
			json: {
				id,
				boardId,
				name,
				description,
				workspaceId,
				categoryId,
				priority,
				assigneeUserId: assigneeUserId ?? null,
			},
		})
		.json<Item>();

interface MoveItemsRequest {
	/** In the order they get on the target board. */
	ids: Array<string>;
	workspaceId: string;
	targetBoardId: string;
	/** Not one of `ids`. */
	afterItemId: string | null;
}

/** The most items the server takes in one bulk request. */
const BULK_MAX = 100;

/**
 * Moves items to below `afterItemId`, one after the other, or to the top when
 * it is null. The server moves all the items in a request or none of them. More
 * than it takes at once go in several, so if one fails, the ones before it have
 * moved.
 */
export const moveItems = async ({
	ids,
	workspaceId,
	targetBoardId,
	afterItemId,
}: MoveItemsRequest) => {
	if (ids.length === 1) {
		// The activity log tells more about an item that moves alone.
		await api.put(`api/item/${ids[0]}/move`, {
			json: { afterItemId, targetBoardId, workspaceId },
		});
		return;
	}

	const items = ids.map((id, i) => ({
		id,
		targetBoardId,
		afterItemId: i === 0 ? afterItemId : ids[i - 1],
	}));
	for (let start = 0; start < items.length; start += BULK_MAX) {
		await api.patch("api/item/bulk", {
			json: { workspaceId, items: items.slice(start, start + BULK_MAX) },
		});
	}
};

interface UpdateItemRequest {
	id: string;
	workspaceId: string;
	name?: string;
	description?: string;
	priority?: Priorities;
	categoryId: string | null;
	/** When set, move the item to the top of this board in the same request. */
	targetBoardId?: string | null;
	/** When true, apply assigneeUserId (null clears). Omit both to leave assignee unchanged. */
	assigneeUserId?: string | null;
	assigneeUserIdSpecified?: boolean;
}

export const updateItem = ({
	id,
	workspaceId,
	name,
	description,
	priority,
	categoryId,
	targetBoardId,
	assigneeUserId,
	assigneeUserIdSpecified,
}: UpdateItemRequest) =>
	api
		.patch(`api/item/${id}`, {
			json: {
				name,
				description,
				priority,
				categoryId,
				workspaceId,
				...(targetBoardId ? { targetBoardId } : {}),
				...(assigneeUserIdSpecified
					? {
							assigneeUserIdSpecified: true,
							assigneeUserId: assigneeUserId ?? null,
						}
					: {}),
			},
		})
		.json<Item>();

export const setItemsCategory = (
	itemIds: Array<string>,
	categoryId: string | null,
	workspaceId: string,
) =>
	api.put("api/item/category/bulk", {
		json: { itemIds, categoryId, workspaceId },
	});

export const setItemsPriority = (
	itemIds: Array<string>,
	newPriority: Priorities,
	workspaceId: string,
) =>
	api.put("api/item/prio/bulk", {
		json: { itemIds, newPriority, workspaceId },
	});
