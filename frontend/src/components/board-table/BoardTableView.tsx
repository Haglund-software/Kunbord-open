import { Box, Button, Container, Stack } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Archive } from "lucide-react";
import { useState } from "react";
import { useBoardSettings } from "@/components/board/BoardSettings";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { ListEmptyState } from "@/components/ui/list/ListEmptyState";
import { ListPagination } from "@/components/ui/list/ListPagination";
import { SelectionBar } from "@/components/ui/list/SelectionBar";
import { translations } from "@/i18n/translations";
import { useAllBoardItemsStatus, useBoards } from "@/lib/hooks/boardsStore";
import { useBoardActions } from "@/lib/hooks/useBoardActions";
import { useRetryBoardItems } from "@/lib/hooks/useRetryBoardItems";
import { paginate } from "@/lib/utils/paginate";
import { useListSelection } from "@/utils/hooks/useListSelection";
import { useOpenNewItem } from "@/utils/hooks/useOpenNewItem";
import { useWorkspaceItemAccess } from "@/utils/hooks/useWorkspaceItemAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { BoardTableHeader } from "./components/BoardTableHeader";
import { BoardTableLoadFailed } from "./components/BoardTableLoadFailed";
import { BoardTableRow } from "./components/BoardTableRow";
import { BoardTableToolbar } from "./components/BoardTableToolbar";
import type { BoardTableSort } from "./lib/boardTableList";
import {
	ALL_BOARDS,
	BOARD_TABLE_PAGE_SIZE,
	buildBoardTableRows,
	filterBoardTableRows,
	sortBoardTableRows,
} from "./lib/boardTableList";

/**
 * List view of every item on the workspace's boards, with search, a board
 * filter, sorting and bulk archive. Inside a `BoardSettingsProvider`.
 */
export function BoardTableView() {
	const boards = useBoards() ?? [];
	const itemsStatus = useAllBoardItemsStatus();
	const retryItems = useRetryBoardItems();
	const { archiveItems } = useBoardActions();
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].boardTable;
	const { canDeleteItems } = useWorkspaceItemAccess();
	const {
		canEditItems,
		categories,
		isSharedWorkspace,
		collaborators,
		collaboratorsPending,
	} = useBoardSettings();
	const openNewItem = useOpenNewItem();

	const [search, setSearch] = useState("");
	const [boardId, setBoardId] = useState(ALL_BOARDS);
	const [sort, setSort] = useState<BoardTableSort>("board");
	const [pageIndex, setPageIndex] = useState(0);
	const [archivePending, setArchivePending] = useState(false);

	const rows = buildBoardTableRows(boards, categories);
	// A board that was deleted elsewhere falls back to every board.
	const activeBoardId = boards.some((board) => board.id === boardId)
		? boardId
		: ALL_BOARDS;
	const shownBoards =
		activeBoardId === ALL_BOARDS
			? boards
			: boards.filter((board) => board.id === activeBoardId);
	const filtered = filterBoardTableRows(
		rows,
		{ query: search, boardId: activeBoardId },
		locale,
	);
	const page = paginate(
		sortBoardTableRows(filtered, sort, locale),
		pageIndex,
		BOARD_TABLE_PAGE_SIZE,
	);
	const selection = useListSelection(new Set(filtered.map((r) => r.item.id)));
	const selectedCount = selection.selectedIds.length;

	// Archiving needs delete access, so selection only exists for it.
	const selectable = canDeleteItems;
	const showMenu = canEditItems;

	const pageIds = page.items.map((row) => row.item.id);
	const selectedOnPage = pageIds.filter(selection.isSelected).length;
	const pageSelection =
		selectedOnPage === 0
			? false
			: selectedOnPage === pageIds.length
				? true
				: "indeterminate";

	const archiveSelected = async () => {
		if (archivePending) return;
		setArchivePending(true);
		try {
			await archiveItems(new Set(selection.selectedIds));
		} finally {
			setArchivePending(false);
			selection.clear();
		}
	};

	const resetPage =
		<T,>(set: (value: T) => void) =>
		(value: T) => {
			set(value);
			setPageIndex(0);
		};

	// The first load shows every board's items or none: rows would jump around as
	// the rest came in. After that a board that is loading, such as one a teammate
	// just added, must not take the other boards' rows away.
	const [firstLoadDone, setFirstLoadDone] = useState(false);
	const isLoaded = boards.every(({ id }) => itemsStatus[id] !== "loading");
	if (!firstLoadDone && isLoaded && boards.length > 0) setFirstLoadDone(true);

	const hasRows = shownBoards.some((board) => board.items.length > 0);
	const keepsRows = firstLoadDone && hasRows;
	const isLoading = shownBoards.some(({ id }) => itemsStatus[id] === "loading");
	const hasFailed = shownBoards.some(({ id }) => itemsStatus[id] === "failed");

	const list =
		isLoading && !keepsRows ? (
			<SimpleLoader text={translations[locale].itemContainer.loadingItems} />
		) : hasFailed && !hasRows ? (
			<ListEmptyState
				variant="error"
				title={translations[locale].itemContainer.loadFailedHeading}
				description={translations[locale].itemContainer.loadFailedBody}
				action={{
					label: translations[locale].common.error.retry,
					onClick: () => retryItems(shownBoards.map((board) => board.id)),
				}}
			/>
		) : rows.length === 0 ? (
			<ListEmptyState
				variant="empty"
				title={t.emptyTitle}
				description={t.emptyBody}
			/>
		) : filtered.length === 0 ? (
			<ListEmptyState variant="noResults" title={t.noResults} />
		) : (
			<>
				<BoardTableHeader
					locale={locale}
					isShared={isSharedWorkspace}
					hasMenu={showMenu}
					selectable={selectable}
					pageSelection={pageSelection}
					onTogglePage={(checked) => selection.setMany(pageIds, checked)}
					totalLabel={t.itemCount(filtered.length)}
				/>
				<Box as="ul" listStyleType="none" m="0" p="0">
					{page.items.map((row) => (
						<BoardTableRow
							key={row.item.id}
							row={row}
							locale={locale}
							isShared={isSharedWorkspace}
							collaborators={collaborators}
							collaboratorsPending={collaboratorsPending}
							showMenu={showMenu}
							selectable={selectable}
							selected={selection.isSelected(row.item.id)}
							onToggle={() => selection.toggle(row.item.id)}
						/>
					))}
				</Box>
				<Box borderTopWidth="1px" borderColor="border.muted">
					<ListPagination
						page={page}
						rangeLabel={t.pageRange(page.from, page.to, page.total)}
						previousLabel={t.previous}
						nextLabel={t.next}
						onPageChange={setPageIndex}
					/>
				</Box>
			</>
		);

	return (
		<Box as="main" bg="bg" flex="1" minH="0">
			<Container maxW="6xl" px={{ base: 1, md: 4 }} pb={{ base: 4, md: 8 }}>
				<Stack gap={{ base: 3, md: 4 }}>
					<BoardTableToolbar
						locale={locale}
						boards={boards}
						search={search}
						onSearchChange={resetPage(setSearch)}
						boardId={activeBoardId}
						onBoardChange={resetPage(setBoardId)}
						sort={sort}
						onSortChange={resetPage(setSort)}
						onNewItem={
							canEditItems
								? () =>
										openNewItem(
											activeBoardId === ALL_BOARDS ? null : activeBoardId,
										)
								: undefined
						}
					/>

					<Box
						borderWidth="1px"
						borderColor="border"
						rounded="lg"
						overflow="hidden"
					>
						{keepsRows && (
							<BoardTableLoadFailed
								locale={locale}
								boards={shownBoards}
								itemsStatus={itemsStatus}
							/>
						)}
						{list}
					</Box>

					{selectable && selectedCount > 0 && (
						<SelectionBar
							label={t.selectedCount(selectedCount)}
							clearLabel={t.clearSelection}
							onClear={selection.clear}
						>
							<Button
								size="sm"
								variant="outline"
								loading={archivePending}
								onClick={() => void archiveSelected()}
							>
								<Archive />
								{t.archiveSelected}
							</Button>
						</SelectionBar>
					)}
				</Stack>
			</Container>
		</Box>
	);
}
