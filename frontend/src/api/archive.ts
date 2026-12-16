import type { ArchivedItem } from "@/lib/types/archive";
import type { Priorities } from "@/lib/types/item";
import { api } from "./client";

export const getArchivedItems = (workspaceId: string) =>
	api
		.get("api/archive", { searchParams: { workspaceId } })
		.json<Array<ArchivedItem>>();

export const archiveItem = (workspaceId: string, itemId: string) =>
	api
		.post("api/archive", { json: { workspaceId, itemId } })
		.json<ArchivedItem>();

/** Archives several board items in one transaction: all of them or none. */
export const archiveItems = (workspaceId: string, itemIds: Array<string>) =>
	api.post("api/archive/bulk", { json: { workspaceId, itemIds } });

interface CreateArchivedItemRequest {
	id: string;
	workspaceId: string;
	name: string;
	description: string;
	priority: Priorities;
	categoryId: string | null;
	assigneeUserId?: string | null;
}

/** Creates an item directly in the workspace archive, without placing it on a board. */
export const createArchivedItem = ({
	id,
	workspaceId,
	name,
	description,
	priority,
	categoryId,
	assigneeUserId,
}: CreateArchivedItemRequest) =>
	api
		.post("api/archive/items", {
			json: {
				id,
				workspaceId,
				name,
				description,
				priority,
				categoryId,
				assigneeUserId: assigneeUserId ?? null,
			},
		})
		.json<ArchivedItem>();

export const restoreArchivedItems = (
	workspaceId: string,
	boardId: string,
	itemIds: Array<string>,
) =>
	api.post("api/archive/restore", {
		json: { workspaceId, boardId, itemIds },
	});

export const deleteArchivedItems = (
	workspaceId: string,
	itemIds: Array<string>,
) => api.delete("api/archive/bulk", { json: { workspaceId, itemIds } });
