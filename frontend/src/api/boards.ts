import type { Locale } from "@/i18n/translations";
import type {
	Board,
	BoardHeader,
	BoardSummary,
	BoardTemplateId,
} from "@/lib/types/board";
import type { Item } from "@/lib/types/item";
import { api, ignoringNotFound, TIMEOUT } from "./client";

/** Every board in order, without the items. */
export const getBoardNames = (workspaceId: string) =>
	api
		.get("api/board/names", { searchParams: { workspaceId } })
		.json<Array<BoardHeader>>();

/** One board's items, in order. */
export const getBoardItems = (workspaceId: string, boardId: string) =>
	api
		.get(`api/board/${boardId}/items`, { searchParams: { workspaceId } })
		.json<Array<Item>>();

/** Every board with its item count, without the items. */
export const getBoardSummaries = (workspaceId: string) =>
	api
		.get("api/board/details", { searchParams: { workspaceId } })
		.json<Array<BoardSummary>>();

interface CreateBoardRequest {
	/** Picked once per create, so a retry returns the same board instead of adding another. */
	id: string;
	name: string;
	workspaceId: string;
	boardColorId: string;
	description?: string;
}

export const createBoard = ({
	id,
	name,
	workspaceId,
	boardColorId,
	description,
}: CreateBoardRequest) =>
	api
		.post("api/board/", {
			json: { id, name, colorId: boardColorId, description, workspaceId },
			// Safe to repeat: the backend answers a known id with the existing board.
			retry: { limit: 2, methods: ["post"] },
		})
		.json<Board>();

export const createBoardsFromTemplate = ({
	templateId,
	workspaceId,
	locale,
}: {
	templateId: BoardTemplateId;
	workspaceId: string;
	locale: Locale;
}) =>
	api
		.post("api/board/template", {
			json: { templateId, workspaceId, locale },
			timeout: TIMEOUT.template,
		})
		.json<Array<Board>>();

interface UpdateBoardRequest {
	id: string;
	workspaceId: string;
	name?: string;
	description?: string;
	colorId?: string;
}

export const updateBoard = ({
	id,
	workspaceId,
	name,
	description,
	colorId,
}: UpdateBoardRequest) =>
	api
		.patch(`api/board/${id}`, {
			json: { name, description, workspaceId, colorId },
		})
		.json<Board>();

export const moveBoard = (
	boardId: string,
	afterBoardId: string | null,
	workspaceId: string,
) =>
	api.put(`api/board/move/${boardId}`, {
		json: { afterBoardId, workspaceId },
	});

/** Moves every item on the board to the workspace archive; the board itself stays. */
export const clearBoard = (boardId: string, workspaceId: string) =>
	api.delete(`api/board/${boardId}/items`, { searchParams: { workspaceId } });

export const deleteBoard = (boardId: string, workspaceId: string) =>
	ignoringNotFound(
		api.delete(`api/board/${boardId}`, { searchParams: { workspaceId } }),
	);
