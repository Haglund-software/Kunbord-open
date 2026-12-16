import { Box, Button, Container, Stack } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { Archive } from "lucide-react";
import { useState } from "react";
import { ListEmptyState } from "@/components/ui/list/ListEmptyState";
import { ListPagination } from "@/components/ui/list/ListPagination";
import { SelectionBar } from "@/components/ui/list/SelectionBar";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import { useBoards } from "@/lib/hooks/boardsStore";
import { useBoardActions } from "@/lib/hooks/useBoardActions";
import { paginate } from "@/lib/utils/paginate";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { categoriesQuery } from "@/queries";
import { useListSelection } from "@/utils/hooks/useListSelection";
import { useOpenNewItem } from "@/utils/hooks/useOpenNewItem";
import { useSharedWorkspaceCollaborators } from "@/utils/hooks/useSharedWorkspaceCollaborators";
import { useWorkspaceItemAccess } from "@/utils/hooks/useWorkspaceItemAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { BoardTableHeader } from "./components/BoardTableHeader";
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
 * filter, sorting and bulk archive.
 */
export function BoardTableView() {
	const boards = useBoards() ?? [];
	const { archiveItems } = useBoardActions();
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].boardTable;
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom);
	const { isSignedIn } = useAuth();
	const { canEditItems, canDeleteItems } = useWorkspaceItemAccess();
	const openNewItem = useOpenNewItem();
	const {
		isShared,
		collaborators,
		isPending: collaboratorsPending,
	} = useSharedWorkspaceCollaborators();
	const { data: categories = [] } = useQuery(
		categoriesQuery(workspaceId, isSignedIn === true),
	);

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

	const list =
		rows.length === 0 ? (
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
					isShared={isShared}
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
							categories={categories}
							isShared={isShared}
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
