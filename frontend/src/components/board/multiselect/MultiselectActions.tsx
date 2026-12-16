import {
	Button,
	CloseButton,
	Dialog,
	Flex,
	Portal,
	Text,
} from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import type { LucideIcon } from "lucide-react";
import {
	Archive,
	Eraser,
	Flag,
	ListChecks,
	Tag,
	UserRound,
	X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AssigneePicker } from "@/components/ui/board/AssigneePicker";
import { CategoryPicker } from "@/components/ui/board/CategoryPicker";
import { PriorityPicker } from "@/components/ui/board/PriorityPicker";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import { useBoards } from "@/lib/hooks/boardsStore";
import { useBoardActions } from "@/lib/hooks/useBoardActions";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { categoriesQuery } from "@/queries";
import {
	useMultiselectMode,
	useSelectedItemIds,
} from "@/utils/hooks/useMultiselectMode";
import { useSharedWorkspaceCollaborators } from "@/utils/hooks/useSharedWorkspaceCollaborators";
import { useWorkspaceItemAccess } from "@/utils/hooks/useWorkspaceItemAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";
import type { MultiselectAction } from "@/utils/jotai/Multiselect";
import {
	multiselectActionRequestAtom,
	multiselectHostReadyAtom,
} from "@/utils/jotai/Multiselect";

export interface MultiselectActionButton {
	action: MultiselectAction;
	icon: LucideIcon;
	label: string;
}

/** Bulk actions the current user can run. Assignee needs a shared workspace, archive needs delete access. */
export function useMultiselectActionButtons(): Array<MultiselectActionButton> {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.multiselect;
	const { canDeleteItems } = useWorkspaceItemAccess();
	const { isShared } = useSharedWorkspaceCollaborators();

	const buttons: Array<MultiselectActionButton> = [
		{ action: "category", icon: Tag, label: t.category },
		{ action: "priority", icon: Flag, label: t.priority },
	];
	if (isShared) {
		buttons.push({ action: "assignee", icon: UserRound, label: t.assignee });
	}
	if (canDeleteItems) {
		buttons.push({ action: "archive", icon: Archive, label: t.archive });
	}
	return buttons;
}

/** Returns the value every item shares, or undefined when they differ. */
function sharedValue<T>(values: Array<T>): T | undefined {
	if (values.length === 0) return undefined;
	return values.every((v) => v === values[0]) ? values[0] : undefined;
}

/** Runs bulk actions requested from the mobile dock or the desktop toolbar. Mount on the board. */
export function MultiselectActionHost() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.multiselect;
	const tAssignee = translations[locale].item.assignee;
	const [action, setAction] = useAtom(multiselectActionRequestAtom);
	const setHostReady = useSetAtom(multiselectHostReadyAtom);
	const selectedIds = useSelectedItemIds();
	const boards = useBoards();
	const actions = useBoardActions();
	const { isActive } = useMultiselectMode();
	const [archivePending, setArchivePending] = useState(false);

	const { isSignedIn } = useAuth();
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom);
	const { data: categories = [] } = useQuery(
		categoriesQuery(workspaceId, isSignedIn === true),
	);
	const { collaborators, isPending: collaboratorsPending } =
		useSharedWorkspaceCollaborators();

	useEffect(() => {
		setHostReady(true);
		return () => {
			setHostReady(false);
			setAction(null);
		};
	}, [setHostReady, setAction]);

	useEffect(() => {
		if (!isActive) setAction(null);
	}, [isActive, setAction]);

	const selectedItems = (boards ?? [])
		.flatMap((board) => board.items)
		.filter((item) => selectedIds.has(item.id));
	const count = selectedItems.length;
	const close = () => setAction(null);

	const sharedCategory = sharedValue(selectedItems.map((i) => i.categoryId));
	const sharedPriority = sharedValue(selectedItems.map((i) => i.priority));
	const sharedAssignee = sharedValue(
		selectedItems.map((i) => i.assigneeUserId),
	);
	const anyAssigned = selectedItems.some((i) => i.assigneeUserId != null);

	const archiveSelected = async () => {
		setArchivePending(true);
		try {
			await actions.archiveItems(selectedIds);
		} finally {
			setArchivePending(false);
			close();
		}
	};

	const titles: Record<MultiselectAction, string> = {
		category: t.setCategory,
		priority: t.setPriority,
		assignee: t.setAssignee,
		archive: t.archiveTitle,
	};

	return (
		<Dialog.Root
			open={action != null && count > 0}
			onOpenChange={(e) => {
				if (!e.open && !archivePending) close();
			}}
			placement={{ base: "bottom", md: "center" }}
			lazyMount
			unmountOnExit
		>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content mx="2">
						<Dialog.Header flexDirection="column" alignItems="flex-start">
							<Dialog.Title>{action ? titles[action] : null}</Dialog.Title>
							<Text fontSize="sm" color="fg.muted">
								{t.itemSelected(count)}
							</Text>
						</Dialog.Header>
						<Dialog.Body pb="6">
							{action === "category" && (
								<CategoryPicker
									categories={categories}
									boardColors={STATIC_BOARD_COLORS}
									currentCategoryId={sharedCategory}
									onSelect={(categoryId) => {
										void actions.bulkChangeCategory(selectedIds, categoryId);
										close();
									}}
								/>
							)}
							{action === "priority" && (
								<PriorityPicker
									value={sharedPriority ?? null}
									onChange={(priority) => {
										void actions.bulkChangePriority(selectedIds, priority);
										close();
									}}
								/>
							)}
							{action === "assignee" && (
								<Flex direction="column" gap="2">
									{sharedAssignee === undefined && anyAssigned && (
										<Button
											size="sm"
											variant="outline"
											color="fg"
											onClick={() => {
												void actions.bulkChangeAssignee(selectedIds, null);
												close();
											}}
										>
											<Eraser />
											{tAssignee.unassign}
										</Button>
									)}
									<AssigneePicker
										collaborators={collaborators}
										assigneeUserId={sharedAssignee ?? null}
										isPending={collaboratorsPending}
										onSelect={(assigneeUserId) => {
											void actions.bulkChangeAssignee(
												selectedIds,
												assigneeUserId,
											);
											close();
										}}
									/>
								</Flex>
							)}
							{action === "archive" && (
								<Text color="fg.muted">{t.archiveBody(count)}</Text>
							)}
						</Dialog.Body>
						{action === "archive" && (
							<Dialog.Footer>
								<Button
									variant="outline"
									disabled={archivePending}
									onClick={close}
								>
									{t.cancel}
								</Button>
								<Button
									loading={archivePending}
									onClick={() => void archiveSelected()}
								>
									<Archive />
									{t.archiveConfirm(count)}
								</Button>
							</Dialog.Footer>
						)}
						<Dialog.CloseTrigger asChild disabled={archivePending}>
							<CloseButton size="sm" />
						</Dialog.CloseTrigger>
					</Dialog.Content>
				</Dialog.Positioner>
			</Portal>
		</Dialog.Root>
	);
}

/** Desktop entry point for multiselect. The mobile dock has its own. */
export function MultiselectToolbar() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.multiselect;
	const { isActive, setActive } = useMultiselectMode();
	const { canEditItems } = useWorkspaceItemAccess();
	const count = useSelectedItemIds().size;
	const setAction = useSetAtom(multiselectActionRequestAtom);
	const buttons = useMultiselectActionButtons();

	if (!canEditItems) return null;

	if (!isActive) {
		return (
			<Button
				size="sm"
				variant="outline"
				aria-label={t.enterAria}
				onClick={() => setActive(true)}
			>
				<ListChecks />
				{translations[locale].common.nav.dockSelect}
			</Button>
		);
	}

	return (
		<Flex
			role="toolbar"
			aria-label={t.toolbarAria}
			align="center"
			gap="2"
			animationName="fade-in, slide-from-right"
			animationDuration="moderate"
		>
			<Text
				fontSize="sm"
				color="fg.muted"
				fontVariantNumeric="tabular-nums"
				me="1"
			>
				{t.itemSelected(count)}
			</Text>
			{buttons.map(({ action, icon: IconComp, label }) => (
				<Button
					key={action}
					size="sm"
					variant="outline"
					disabled={count === 0}
					onClick={() => setAction(action)}
				>
					<IconComp />
					{label}
				</Button>
			))}
			<Button size="sm" variant="subtle" onClick={() => setActive(false)}>
				<X />
				{t.done}
			</Button>
		</Flex>
	);
}
