import {
	Accordion,
	Alert,
	Box,
	Button,
	CloseButton,
	createOverlay,
	Dialog,
	Flex,
	Icon,
	Kbd,
	Portal,
	Text,
	VStack,
} from "@chakra-ui/react";
import { Separator } from "@chakra-ui/react/separator";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { Archive, EllipsisVertical } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ItemEditConflicts } from "@/components/item/ItemEditConflicts";
import { ItemPropertyRows } from "@/components/item/ItemPropertyRows";
import { ItemTextFields } from "@/components/item/ItemTextFields";
import { countItemEditChanges } from "@/components/item/itemEditChanges";
import {
	FORMER_ASSIGNEE,
	useItemEditDraft,
} from "@/components/item/useItemEditDraft";
import { useLiveItem } from "@/components/item/useLiveItem";
import { HotkeyLine, useModKeyLabel } from "@/components/ui/common/HotkeyLine";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import { useMoveTargetBoards } from "@/lib/hooks/boardsStore";
import { useBoardActions } from "@/lib/hooks/useBoardActions";
import type { Category } from "@/lib/types/category";
import type { Item } from "@/lib/types/item";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { categoriesQuery } from "@/queries";
import { useSharedWorkspaceCollaborators } from "@/utils/hooks/useSharedWorkspaceCollaborators";
import { useWorkspaceItemAccess } from "@/utils/hooks/useWorkspaceItemAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";

// ─── Item menu overlay ────────────────────────────────────────────────────────

const dialogId = "custom-item-menu-dialog";

const NO_CATEGORIES: Array<Category> = [];

export function closeItemMenuOverlay() {
	if (dialog.has(dialogId)) void dialog.close(dialogId);
}

interface ItemMenuOverlayDialogProps {
	/** The item as it was when the dialog opened. */
	item: Item;
}

interface ItemMenuProps {
	item: Item;
	/** `cell` drops the card float so the trigger sits in a table cell. */
	placement?: "card" | "cell";
}

const dialog = createOverlay<ItemMenuOverlayDialogProps>((props) => {
	const { item: openedItem, ...overlayProps } = props;

	const { saveItemEdits, archiveItem } = useBoardActions();
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item;
	const tEdit = t.edit;
	const tArchive = t.archiveMenu;
	const { canEditItems, canDeleteItems } = useWorkspaceItemAccess();
	const { isSignedIn } = useAuth();
	const {
		isShared,
		collaborators,
		isPending: collaboratorsPending,
	} = useSharedWorkspaceCollaborators();
	const modKey = useModKeyLabel();
	const nameInputRef = useRef<HTMLInputElement | null>(null);
	const isOpen = overlayProps.open === true;
	const saveInFlight = useRef(false);
	const [isSaving, setIsSaving] = useState(false);
	const { item: currentItem, isGone } = useLiveItem(
		openedItem,
		isSaving || !isOpen,
	);
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom);
	const { data: categories = NO_CATEGORIES } = useQuery(
		categoriesQuery(workspaceId, isSignedIn === true),
	);
	const filteredBoards = useMoveTargetBoards(currentItem.boardId);
	const draft = useItemEditDraft(currentItem, { trackAssignee: isShared });
	const name = draft.fieldValue("name");
	const description = draft.fieldValue("description");
	const draftPriority = draft.fieldValue("priority");
	const draftCategoryId = draft.fieldValue("categoryId");
	const draftAssigneeUserId = draft.fieldValue("assigneeUserId");
	const [selectedBoard, setSelectedBoard] = useState<string | null>(null);
	// Someone else can move the item to the board chosen here.
	const moveToBoardId =
		selectedBoard === currentItem.boardId ? null : selectedBoard;

	// Start from a clean draft whenever the dialog opens or switches item.
	// The form is frozen at that moment; live changes from other users are
	// reported as conflicts instead of being copied in.
	const resetForOpen = useEffectEvent(() => {
		draft.reset();
		setSelectedBoard(null);
	});
	// biome-ignore lint/correctness/useExhaustiveDependencies: currentItem.id re-runs the reset when the open dialog switches item.
	useEffect(() => {
		if (!isOpen) return;
		resetForOpen();
	}, [isOpen, currentItem.id]);

	const hasConflicts = draft.conflicts.length > 0;

	const pendingChanges = countItemEditChanges(
		{
			name: draft.originalOf("name"),
			description: draft.originalOf("description"),
			priority: draft.originalOf("priority"),
			categoryId: draft.originalOf("categoryId"),
			assigneeUserId: draft.originalOf("assigneeUserId"),
		},
		{
			name,
			description,
			priority: draftPriority,
			categoryId: draftCategoryId,
			assigneeUserId: draftAssigneeUserId,
			trackAssignee: isShared,
			moveToBoardId,
		},
	);

	const handleSave = async (closeOnComplete = true) => {
		if (!canEditItems || saveInFlight.current || hasConflicts || isGone) return;
		const trimmed = name.trim();
		if (!trimmed) {
			nameInputRef.current?.focus();
			return;
		}
		if (pendingChanges === 0) return;

		const nameChanged = trimmed !== draft.originalOf("name");
		const descriptionChanged = description !== draft.originalOf("description");
		const priorityChanged = draftPriority !== draft.originalOf("priority");
		const categoryChanged = draftCategoryId !== draft.originalOf("categoryId");
		// A former assignee has no id to save, so keeping them is never a change.
		const assigneeChanged =
			isShared &&
			draftAssigneeUserId !== FORMER_ASSIGNEE &&
			draftAssigneeUserId !== draft.originalOf("assigneeUserId");

		saveInFlight.current = true;
		setIsSaving(true);
		try {
			const saved = await saveItemEdits({
				itemId: currentItem.id,
				name: nameChanged ? trimmed : undefined,
				description: descriptionChanged ? description : undefined,
				priority: priorityChanged ? draftPriority : undefined,
				categoryId: categoryChanged ? draftCategoryId : undefined,
				categoryIdSpecified: categoryChanged,
				assigneeUserId: assigneeChanged ? draftAssigneeUserId : undefined,
				assigneeUserIdSpecified: assigneeChanged,
				moveToBoardId,
			});

			if (saved) {
				// The saved values are the new starting point for further edits.
				draft.commit({ name: trimmed });
				if (closeOnComplete || moveToBoardId) {
					props.onOpenChange?.({ open: false });
				}
			}
		} finally {
			saveInFlight.current = false;
			setIsSaving(false);
		}
	};

	useHotkey("Mod+S", () => handleSave(false), {
		enabled: isOpen && canEditItems,
		conflictBehavior: "replace",
	});
	useHotkey("Mod+Shift+S", () => handleSave(true), {
		enabled: isOpen && canEditItems,
		conflictBehavior: "replace",
	});

	const handleArchiveItem = () => {
		void archiveItem(currentItem.boardId, currentItem.id);
		props.onOpenChange?.({ open: false });
	};

	if (!currentItem.id) return null;

	return (
		<Dialog.Root
			unmountOnExit={true}
			id={dialogId}
			{...overlayProps}
			role="dialog"
			lazyMount={true}
			size={{ mdDown: "full", md: "lg" }}
			initialFocusEl={() => nameInputRef.current}
			onExitComplete={() => {
				draft.reset();
				setSelectedBoard(null);
			}}
		>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content>
						<Dialog.Header>
							<Dialog.Title>{tEdit.dialogTitle}</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body
							minW={0}
							px={{ base: 3, mdDown: 2 }}
							pb={{ base: 2, mdDown: 0 }}
							display="grid"
							gap={{ base: 4, mdDown: 1 }}
						>
							{isGone && (
								<Alert.Root status="warning" borderRadius="md" role="alert">
									<Alert.Indicator />
									<Alert.Content>
										<Alert.Title>{tEdit.gone.title}</Alert.Title>
										<Alert.Description>
											{tEdit.gone.body}
											{pendingChanges > 0 && ` ${tEdit.gone.unsaved}`}
										</Alert.Description>
									</Alert.Content>
								</Alert.Root>
							)}

							<ItemEditConflicts
								conflicts={draft.conflicts}
								t={tEdit.conflict}
								onUseTheirs={draft.acceptTheirs}
								onKeepMine={draft.keepMine}
							/>

							<ItemTextFields
								name={name}
								onNameChange={(value) => draft.setField("name", value)}
								description={description}
								onDescriptionChange={(value) =>
									draft.setField("description", value)
								}
								nameLabel={tEdit.nameLabel}
								namePlaceholder={tEdit.namePlaceholder}
								descriptionLabel={tEdit.descLabel}
								descriptionPlaceholder={tEdit.descPlaceholder}
								descriptionRows={4}
								readOnly={!canEditItems}
								nameInputRef={nameInputRef}
							/>

							<Separator />

							<ItemPropertyRows
								idPrefix="edit-item"
								disabled={!canEditItems}
								isSignedIn={isSignedIn === true}
								priority={draftPriority}
								onPriorityChange={(value) => draft.setField("priority", value)}
								categories={categories}
								categoryId={draftCategoryId}
								onCategoryChange={(value) =>
									draft.setField("categoryId", value)
								}
								showAssignee={isShared}
								collaborators={collaborators}
								collaboratorsPending={collaboratorsPending}
								assigneeUserId={draftAssigneeUserId}
								onAssigneeChange={(value) =>
									draft.setField("assigneeUserId", value)
								}
								boards={filteredBoards}
								moveToBoardId={moveToBoardId}
								onMoveToBoardChange={setSelectedBoard}
							/>

							{canDeleteItems && (
								<>
									<Separator />

									<Accordion.Root collapsible w="full">
										<Accordion.Item value="archive" borderBottomWidth="0">
											<Flex
												direction={{ base: "column", sm: "row" }}
												justify={{ sm: "space-between" }}
												align={{ base: "stretch", sm: "center" }}
												gap={{ base: 1, sm: 3 }}
												minH="8"
												w="full"
												minW={0}
											>
												<Accordion.ItemTrigger
													flex={{ base: "1", sm: "none" }}
													w={{ base: "full", sm: "44" }}
													py="0"
													gap="2"
													fontWeight="medium"
													fontSize="sm"
													whiteSpace={{ base: "normal", sm: "nowrap" }}
													minW={0}
												>
													<Icon size="sm" color="fg.muted" flexShrink={0}>
														<Archive />
													</Icon>
													{tArchive.dialogTitle}
													<Accordion.ItemIndicator />
												</Accordion.ItemTrigger>
												<Box
													maxW={{ base: "full", sm: "96" }}
													w="full"
													minW={0}
													display="flex"
													justifyContent={{
														base: "flex-start",
														sm: "flex-end",
													}}
												>
													<Button
														size="sm"
														variant="outline"
														disabled={isGone}
														onClick={handleArchiveItem}
													>
														<Archive />
														{tArchive.triggerLabel}
													</Button>
												</Box>
											</Flex>
											<Accordion.ItemContent>
												<Accordion.ItemBody px="0" py="1">
													<Text color="fg.muted" fontSize="sm">
														{tArchive.body}
													</Text>
												</Accordion.ItemBody>
											</Accordion.ItemContent>
										</Accordion.Item>
									</Accordion.Root>
								</>
							)}
							<Separator />
						</Dialog.Body>
						<Dialog.Footer gap={{ base: 3, smDown: 1 }} alignItems="center">
							<VStack align="start" gap="2" me="auto" hideBelow={"sm"}>
								{canEditItems && (
									<>
										<HotkeyLine
											label={tEdit.shortcutSave}
											keys={
												<>
													<Kbd>{modKey}</Kbd>+<Kbd>S</Kbd>
												</>
											}
										/>
										<HotkeyLine
											label={tEdit.shortcutSaveAndClose}
											keys={
												<>
													<Kbd>{modKey}</Kbd>+<Kbd>Shift</Kbd>+<Kbd>S</Kbd>
												</>
											}
										/>
									</>
								)}
								<HotkeyLine
									label={tEdit.shortcutCancel}
									keys={<Kbd>Esc</Kbd>}
								/>
							</VStack>
							{pendingChanges > 0 && (
								<Text fontSize="sm" color="fg.muted">
									{tEdit.pendingChanges(pendingChanges)}
								</Text>
							)}
							<Dialog.ActionTrigger asChild>
								<Button variant="outline">{tEdit.cancelBtn}</Button>
							</Dialog.ActionTrigger>
							<Button
								onClick={() => handleSave(true)}
								disabled={
									!canEditItems ||
									isSaving ||
									isGone ||
									hasConflicts ||
									name.trim() === "" ||
									pendingChanges === 0
								}
							>
								{tEdit.saveBtn}
							</Button>
						</Dialog.Footer>
						<Dialog.CloseTrigger asChild>
							<CloseButton size="sm" />
						</Dialog.CloseTrigger>
					</Dialog.Content>
				</Dialog.Positioner>
			</Portal>
		</Dialog.Root>
	);
});

/** Opens the edit dialog, which follows the item on its own from there. */
export default function ItemMenu({ item, placement = "card" }: ItemMenuProps) {
	return (
		<Box float={placement === "cell" ? "none" : "right"}>
			<Button
				aria-label={`Menu button for item with id: ${item.id}`}
				color={"fg"}
				variant="subtle"
				bg={"transparent"}
				size="md"
				onClick={() => void dialog.open(dialogId, { item })}
			>
				<EllipsisVertical />
			</Button>
		</Box>
	);
}

export function ItemMenuOverlayViewport() {
	return <dialog.Viewport />;
}
