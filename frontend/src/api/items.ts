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

interface MoveItemRequest {
	id: string;
	workspaceId: string;
	targetBoardId: string;
	afterItemId: string | null;
}

export const moveItem = ({
	id,
	workspaceId,
	targetBoardId,
	afterItemId,
}: MoveItemRequest) =>
	api.put(`api/item/${id}/move`, {
		json: { afterItemId, targetBoardId, workspaceId },
	});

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
