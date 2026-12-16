import { Box, Button, Container, Heading, Stack, Text } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { ArchiveRestore, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { RedirectToSignInPage } from "@/components/ui/auth/RedirectToSignInPage";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { selectAppView } from "@/components/ui/common/ViewModeSwitch";
import { ListEmptyState } from "@/components/ui/list/ListEmptyState";
import { ListPagination } from "@/components/ui/list/ListPagination";
import { ListSkeleton } from "@/components/ui/list/ListSkeleton";
import { SelectionBar } from "@/components/ui/list/SelectionBar";
import type { Locale } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import type { ArchivedItem } from "@/lib/types/archive";
import { paginate } from "@/lib/utils/paginate";
import { categoriesQuery } from "@/queries";
import { useBoardSummaries } from "@/utils/hooks/useBoardSummaries";
import { useListSelection } from "@/utils/hooks/useListSelection";
import { useSharedWorkspaceCollaborators } from "@/utils/hooks/useSharedWorkspaceCollaborators";
import { useWorkspaceItemAccess } from "@/utils/hooks/useWorkspaceItemAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { appViewSelectorAtom } from "@/utils/jotai/PrivateBoards";
import { ArchiveItemRow } from "./components/ArchiveItemRow";
import { ArchiveListHeader } from "./components/ArchiveListHeader";
import { ArchiveToolbar } from "./components/ArchiveToolbar";
import { DeleteItemsDialog } from "./components/DeleteItemsDialog";
import { RestoreItemsDialog } from "./components/RestoreItemsDialog";
import { useArchiveItems } from "./hooks/useArchiveItems";
import { useArchiveMutations } from "./hooks/useArchiveMutations";
import type { ArchiveSort } from "./lib/archiveList";
import {
	ARCHIVE_BULK_MAX,
	ARCHIVE_PAGE_SIZE,
	filterArchivedItems,
	sortArchivedItems,
} from "./lib/archiveList";

interface ArchiveDialogState {
	kind: "restore" | "delete";
	/** Captured on open, so the count stays put while the dialog closes. */
	itemIds: Array<string>;
	open: boolean;
}

function ArchivePageShell({
	title,
	subtitle,
	children,
}: {
	title: string;
	subtitle?: string;
	children?: ReactNode;
}) {
	return (
		<Box as="main" bg="bg" flex="1" minH="0">
			<Container maxW="6xl" px={{ base: 3, md: 6 }} py={{ base: 4, md: 8 }}>
				<Stack gap={{ base: 4, md: 6 }}>
					<Stack gap="1">
						<Heading as="h1" size={{ base: "xl", md: "2xl" }}>
							{title}
						</Heading>
						{subtitle && (
							<Text fontSize="sm" color="fg.muted">
								{subtitle}
							</Text>
						)}
					</Stack>
					{children}
				</Stack>
			</Container>
		</Box>
	);
}

export function ArchiveIndexPage() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale];
	const setAppView = useSetAtom(appViewSelectorAtom);
	const { isLoaded, isSignedIn } = useAuth();
	const archive = useArchiveItems();

	if (!isLoaded) return <SimpleLoader text={t.common.signingIn} flex="1" />;
	if (!isSignedIn) return <RedirectToSignInPage />;

	if (archive.needsOnboarding) {
		return (
			<ArchivePageShell
				title={t.archive.onboardingTitle}
				subtitle={t.archive.onboardingBody}
			>
				<Box>
					<Button asChild>
						<Link
							to="/"
							onClick={() => selectAppView("archive", "kanban", setAppView)}
						>
							{t.archive.onboardingCta}
						</Link>
					</Button>
				</Box>
			</ArchivePageShell>
		);
	}

	if (!archive.workspace) return <ArchivePageShell title={t.archive.heading} />;

	return (
		<ArchivePageShell
			title={t.archive.heading}
			subtitle={
				// The empty state already says there is nothing archived.
				archive.isLoading || archive.isError || archive.items.length === 0
					? undefined
					: t.archive.itemCount(archive.items.length)
			}
		>
			{/* Keyed so search, sort and selection reset per workspace. */}
			<ArchiveView
				key={archive.workspace.id}
				locale={locale}
				workspaceId={archive.workspace.id}
				items={archive.items}
				isLoading={archive.isLoading}
				isError={archive.isError}
				onRetry={archive.retry}
			/>
		</ArchivePageShell>
	);
}

function ArchiveView({
	locale,
	workspaceId,
	items,
	isLoading,
	isError,
	onRetry,
}: {
	locale: Locale;
	workspaceId: string;
	items: Array<ArchivedItem>;
	isLoading: boolean;
	isError: boolean;
	onRetry: () => void;
}) {
	const t = translations[locale].archive;
	const { isSignedIn } = useAuth();
	const { canDeleteItems, canPurgeArchivedItems } = useWorkspaceItemAccess();
	const {
		isShared,
		collaborators,
		isPending: collaboratorsPending,
	} = useSharedWorkspaceCollaborators();
	const { data: categories = [] } = useQuery(
		categoriesQuery(workspaceId, isSignedIn === true),
	);
	const { boards, pending: boardsPending } = useBoardSummaries(workspaceId);

	const [search, setSearch] = useState("");
	const [sort, setSort] = useState<ArchiveSort>("newest");
	const [pageIndex, setPageIndex] = useState(0);
	const [dialog, setDialog] = useState<ArchiveDialogState | null>(null);
	const closeDialog = () =>
		setDialog((prev) => (prev ? { ...prev, open: false } : prev));

	const filtered = filterArchivedItems(items, search, locale);
	const page = paginate(
		sortArchivedItems(filtered, sort, locale),
		pageIndex,
		ARCHIVE_PAGE_SIZE,
	);
	const selection = useListSelection(new Set(filtered.map((i) => i.id)));
	const selectedCount = selection.selectedIds.length;

	const { restore, remove } = useArchiveMutations(workspaceId, () => {
		closeDialog();
		selection.clear();
	});

	const dialogItemIds = dialog?.itemIds ?? [];

	// Restoring needs the same capability as archiving; purging is separate.
	const canRestore = canDeleteItems;
	const canDelete = canPurgeArchivedItems;
	const selectable = canRestore || canDelete;

	const pageIds = page.items.map((item) => item.id);
	const selectedOnPage = pageIds.filter(selection.isSelected).length;
	const pageSelection =
		selectedOnPage === 0
			? false
			: selectedOnPage === pageIds.length
				? true
				: "indeterminate";

	const list = isLoading ? (
		<ListSkeleton />
	) : isError ? (
		<ListEmptyState
			variant="error"
			title={translations[locale].common.error.title}
			action={{
				label: translations[locale].common.error.retry,
				onClick: onRetry,
			}}
		/>
	) : items.length === 0 ? (
		<ListEmptyState
			variant="empty"
			title={t.emptyTitle}
			description={t.emptyBody}
		/>
	) : filtered.length === 0 ? (
		<ListEmptyState variant="noResults" title={t.noResults} />
	) : (
		<>
			<ArchiveListHeader
				locale={locale}
				isShared={isShared}
				selectable={selectable}
				pageSelection={pageSelection}
				onTogglePage={(checked) => selection.setMany(pageIds, checked)}
				totalLabel={t.itemCount(filtered.length)}
			/>
			<Box as="ul" listStyleType="none" m="0" p="0">
				{page.items.map((item) => (
					<ArchiveItemRow
						key={item.id}
						item={item}
						locale={locale}
						categories={categories}
						isShared={isShared}
						collaborators={collaborators}
						collaboratorsPending={collaboratorsPending}
						selectable={selectable}
						selected={selection.isSelected(item.id)}
						onToggle={() => selection.toggle(item.id)}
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
		<>
			{items.length > 0 && (
				<ArchiveToolbar
					locale={locale}
					search={search}
					onSearchChange={(value) => {
						setSearch(value);
						setPageIndex(0);
					}}
					sort={sort}
					onSortChange={(value) => {
						setSort(value);
						setPageIndex(0);
					}}
				/>
			)}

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
					warning={
						selectedCount > ARCHIVE_BULK_MAX
							? t.tooMany(ARCHIVE_BULK_MAX)
							: null
					}
				>
					{canRestore && (
						<Button
							size="sm"
							variant="outline"
							onClick={() =>
								setDialog({
									kind: "restore",
									itemIds: selection.selectedIds,
									open: true,
								})
							}
						>
							<ArchiveRestore />
							{t.restoreSelected}
						</Button>
					)}
					{canDelete && (
						<Button
							size="sm"
							variant="outline"
							colorPalette="red"
							onClick={() =>
								setDialog({
									kind: "delete",
									itemIds: selection.selectedIds,
									open: true,
								})
							}
						>
							<Trash2 />
							{t.deleteSelected}
						</Button>
					)}
				</SelectionBar>
			)}

			<RestoreItemsDialog
				open={dialog?.kind === "restore" && dialog.open}
				locale={locale}
				count={dialogItemIds.length}
				boards={boards}
				boardsPending={boardsPending}
				pending={restore.isPending}
				onConfirm={(boardId) =>
					restore.mutate({ boardId, itemIds: dialogItemIds })
				}
				onClose={closeDialog}
			/>
			<DeleteItemsDialog
				open={dialog?.kind === "delete" && dialog.open}
				locale={locale}
				count={dialogItemIds.length}
				pending={remove.isPending}
				onConfirm={() => remove.mutate(dialogItemIds)}
				onClose={closeDialog}
			/>
		</>
	);
}
