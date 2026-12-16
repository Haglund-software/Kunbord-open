import type { Board } from "@/lib/types/board";

/** Select value for the workspace archive; board destinations use the board id. */
export const ARCHIVE_DESTINATION = "__archive__";

export interface NewItemDestination {
	value: string;
	label: string;
	hex: string | null;
	isArchive: boolean;
}

/**
 * Where a new item can be created: each board in display order, then the
 * archive when the user is allowed to archive.
 */
export function buildNewItemDestinations({
	boards,
	canAddToBoards,
	canAddToArchive,
	archiveLabel,
}: {
	boards: ReadonlyArray<Board> | undefined;
	canAddToBoards: boolean;
	canAddToArchive: boolean;
	archiveLabel: string;
}): Array<NewItemDestination> {
	const boardOptions = canAddToBoards
		? (boards ?? []).map((board) => ({
				value: board.id,
				label: board.name,
				hex: board.boardColor.hexCode,
				isArchive: false,
			}))
		: [];
	const archiveOptions = canAddToArchive
		? [
				{
					value: ARCHIVE_DESTINATION,
					label: archiveLabel,
					hex: null,
					isArchive: true,
				},
			]
		: [];
	return [...boardOptions, ...archiveOptions];
}

/**
 * Default destination when the dialog opens: the board the trigger belongs to,
 * otherwise the first board, otherwise the archive.
 */
export function resolveDefaultDestination(
	options: ReadonlyArray<NewItemDestination>,
	hintBoardId?: string | null,
): string | null {
	const hinted = hintBoardId
		? options.find((option) => option.value === hintBoardId)
		: undefined;
	if (hinted) return hinted.value;
	const firstBoard = options.find((option) => !option.isArchive);
	if (firstBoard) return firstBoard.value;
	return options[0]?.value ?? null;
}
