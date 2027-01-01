import {
	Box,
	Button,
	ButtonGroup,
	CloseButton,
	ColorSwatch,
	Dialog,
	Field,
	Flex,
	Heading,
	HStack,
	Icon,
	Input,
	InputGroup,
	Kbd,
	Portal,
	Separator,
	SimpleGrid,
	Skeleton,
	Span,
	Text,
	Textarea,
	VStack,
} from "@chakra-ui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { isHTTPError } from "ky";
import {
	ArchiveArrowDown,
	OctagonAlert,
	Pencil,
	PlusCircle,
	Search,
	Trash2,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { uuidv7 } from "uuidv7";
import {
	clearBoard,
	createBoard,
	deleteBoard,
	moveBoard,
	updateBoard,
} from "@/api";
import { DefaultError } from "@/components/ui/common/DefaultError";
import {
	HotkeyLine,
	useDialogModEnter,
	useModKeyLabel,
} from "@/components/ui/common/HotkeyLine";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { toaster } from "@/components/ui/common/toaster";
import { Tooltip } from "@/components/ui/common/tooltip";
import { CustomColorSwatch } from "@/components/ui/settings/CustomColorSwatch";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import { translations } from "@/i18n/translations";
import { colorLabel } from "@/lib/colorLabel";
import type { BoardSummary } from "@/lib/types/board";
import type { Item } from "@/lib/types/item";
import {
	SelectedWorkspaceIdAtom,
	useSelectedWorkspace,
} from "@/lib/workspace/selectedWorkspace";
import {
	invalidateBoardContents,
	invalidateBoardNames,
	queryKeys,
	userWorkspacesQuery,
} from "@/queries";
import { useBoardSummaries } from "@/utils/hooks/useBoardSummaries";
import { useWorkspaceBoardManagementAccess } from "@/utils/hooks/useWorkspaceBoardManagementAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { type BoardMove, withBoardMoved } from "./boardMove";
import { filterBoards } from "./filterBoards";
import { LayoutEditor } from "./LayoutEditor";

const NAME_MAX_CHARS = 20;
const DESCRIPTION_MAX_CHARS = 100;
const NO_BOARDS: Array<BoardSummary> = [];

// For the buttons that open a board's dialogs. Not on the ButtonGroup around
// them, which would also restyle the buttons inside the dialogs.
const BOARD_ACTION_BUTTON = {
	size: { mdDown: "sm", md: "md" },
	variant: "outline",
} as const;

function errorToast(title: string, description?: string) {
	toaster.create({ title, description, type: "error", closable: true });
}

function successToast(title: string, description?: string) {
	toaster.create({ title, description, type: "success", closable: true });
}

function NewBoardDialog() {
	const boardColors = STATIC_BOARD_COLORS;
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.board;
	const modKey = useModKeyLabel();

	const defaultColorId = boardColors.find((q) => q.name === "Gray")?.id ?? "";

	const [open, setOpen] = useState(false);

	const [name, setName] = useState("");
	const [description, setDescription] = useState("");

	const [selectedColor, setSelectedColor] = useState(defaultColorId);
	const queryClient = useQueryClient();
	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;

	const mutation = useMutation({
		mutationKey: ["createBoard"],
		mutationFn: async ({
			boardId,
			newBoardName,
			boardColorId,
			newDescription,
		}: {
			boardId: string;
			newBoardName: string;
			boardColorId: string;
			newDescription?: string;
		}) => {
			return await createBoard({
				id: boardId,
				name: newBoardName,
				workspaceId: selectedWorkspaceId ?? "",
				boardColorId,
				description: newDescription,
			});
		},

		onSuccess: (result) => {
			const newBoard: BoardSummary = {
				boardColor: result.boardColor,
				id: result.id,
				description: result.description,
				itemCount: 0,
				name: result.name,
				previousBoard: result.previousBoard,
			};
			const wsId = selectedWorkspaceId;
			if (wsId) {
				queryClient.setQueryData(
					queryKeys.boardSummaries(wsId),
					(old: Array<BoardSummary> = []) => [...old, newBoard],
				);
				// A new board is empty, so it never has to show as loading.
				queryClient.setQueryData(
					queryKeys.boardItems(wsId, result.id),
					(items: Array<Item> = []) => items,
				);
				invalidateBoardNames(queryClient, wsId);
			}
			handleClose();
			mutation.reset();
		},

		onError: () => {
			errorToast(t.toasts.createFailed, t.toasts.tryAgain);
			mutation.reset();
		},
	});

	const handleClose = () => {
		setOpen(false);
		setName("");
		setDescription("");
		setSelectedColor(defaultColorId);
	};

	const handleCreate = () => {
		const trimmedName = name.trim();
		const trimmedDescription = description.trim() || undefined;
		if (!trimmedName || !selectedColor || mutation.isPending) return;

		mutation.mutate({
			boardId: uuidv7(),
			boardColorId: selectedColor,
			newBoardName: trimmedName,
			newDescription: trimmedDescription,
		});
	};

	useDialogModEnter(handleCreate, { enabled: open, role: "create" });

	return (
		<Dialog.Root
			lazyMount
			open={open}
			onOpenChange={(e) => {
				if (!e.open) handleClose();
				else setOpen(true);
			}}
		>
			<Tooltip content={t.createDialog.createTooltip}>
				<Box as="span" display="inline-flex">
					<Dialog.Trigger asChild>
						<Button
							size={{ mdDown: "sm", md: "md", xl: "lg" }}
							variant="outline"
						>
							<PlusCircle /> {t.createDialog.triggerLabel}
						</Button>
					</Dialog.Trigger>
				</Box>
			</Tooltip>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content>
						<Dialog.Header>
							<Dialog.Title>{t.createDialog.title}</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body pb="6" display="grid" gap="5">
							<Box>
								<Field.Root>
									<Field.Label>{t.createDialog.nameLabel}</Field.Label>
									<Input
										placeholder={t.createDialog.namePlaceholder}
										value={name}
										autoFocus
										maxLength={NAME_MAX_CHARS}
										onChange={(e) => {
											setName(e.currentTarget.value.slice(0, NAME_MAX_CHARS));
										}}
									/>
									<Field.HelperText>
										<Span color="fg.muted" textStyle="xs">
											{name.length} / {NAME_MAX_CHARS}
										</Span>
									</Field.HelperText>
								</Field.Root>
							</Box>
							<Separator />
							<Box>
								<Field.Root>
									<Field.Label>{t.createDialog.descLabel}</Field.Label>
									<Textarea
										placeholder={t.createDialog.descPlaceholder}
										value={description}
										maxLength={DESCRIPTION_MAX_CHARS}
										onChange={(e) => {
											setDescription(
												e.currentTarget.value.slice(0, DESCRIPTION_MAX_CHARS),
											);
										}}
									/>
									<Field.HelperText>
										<Span color="fg.muted" textStyle="xs">
											{description.length} / {DESCRIPTION_MAX_CHARS}
										</Span>
									</Field.HelperText>
								</Field.Root>
							</Box>
							<Separator />
							<Box>
								<HStack mb="1" gap="1">
									<Text fontSize="sm" fontWeight="medium">
										{t.createDialog.colorLabel}
									</Text>
									<Text fontSize="xs" color="fg.error" lineHeight="1" mt="0.5">
										{t.createDialog.colorRequired}
									</Text>
								</HStack>
								<Text fontSize="sm" color="fg.muted" mb="3">
									{t.createDialog.colorHint}
								</Text>
								<SimpleGrid gap={2} columns={{ base: 2, sm: 3 }}>
									{boardColors.length === 0 ? (
										<Text fontSize="sm" color="fg.muted" px={1}>
											{t.createDialog.noColors}
										</Text>
									) : (
										boardColors.map((color) => (
											<CustomColorSwatch
												isActive={color.id === selectedColor}
												key={color.id}
												color={color}
												onSelect={() => setSelectedColor(color.id)}
											/>
										))
									)}
								</SimpleGrid>
							</Box>
						</Dialog.Body>
						<Dialog.Footer gap="3" alignItems="center">
							<VStack align="start" gap="1" me="auto">
								<HotkeyLine
									label={t.createDialog.shortcutCreate}
									keys={
										<>
											<Kbd>{modKey}</Kbd>+<Kbd>Enter</Kbd>
										</>
									}
								/>
								<HotkeyLine
									label={t.createDialog.shortcutCancel}
									keys={<Kbd>Esc</Kbd>}
								/>
							</VStack>
							<Dialog.ActionTrigger asChild>
								<Button variant="outline">{t.createDialog.cancelBtn}</Button>
							</Dialog.ActionTrigger>
							<Button
								onClick={handleCreate}
								disabled={!name.trim() || !selectedColor || mutation.isPending}
								loading={mutation.isPending}
							>
								{t.createDialog.createBtn}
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
}

// ─── Edit Board Dialog ───────────────────────────────────────────────────────

function EditBoardDialog({
	boardId,
	boardName,
	boardDescription,
	boardColorId,
	onSuccess,
}: {
	boardId: string;
	boardName: string;
	boardDescription?: string;
	boardColorId: string | null;
	onSuccess: () => void;
}) {
	const boardColors = STATIC_BOARD_COLORS;

	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.board;
	const modKey = useModKeyLabel();

	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [selectedColor, setSelectedColor] = useState("");

	const queryClient = useQueryClient();
	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;

	const handleOpen = () => {
		setName(boardName);
		setDescription(boardDescription ?? "");
		setSelectedColor(boardColorId ?? "");
		setOpen(true);
	};

	const mutation = useMutation({
		mutationFn: async () => {
			const trimmedName = name.trim();
			const trimmedDescription = description.trim();

			return await updateBoard({
				id: boardId,
				workspaceId: selectedWorkspaceId ?? "",
				name: trimmedName !== boardName ? trimmedName : undefined,
				description:
					trimmedDescription !== (boardDescription ?? "")
						? trimmedDescription
						: undefined,
				colorId:
					selectedColor !== (boardColorId ?? "") ? selectedColor : undefined,
			});
		},
		onSuccess: () => {
			const newColor = boardColors.find((c) => c.id === selectedColor) ?? null;
			const trimmedName = name.trim();
			const trimmedDescription = description.trim() || undefined;

			const wsId = selectedWorkspaceId;
			if (wsId) {
				queryClient.setQueryData(
					queryKeys.boardSummaries(wsId),
					(old: Array<BoardSummary> = []) =>
						old.map((b) =>
							b.id === boardId
								? {
										...b,
										name: trimmedName,
										description: trimmedDescription,
										boardColor: newColor,
									}
								: b,
						),
				);
				invalidateBoardNames(queryClient, wsId);
			}

			onSuccess();
			setOpen(false);
			mutation.reset();
		},
		onError: () => {
			errorToast(t.toasts.updateFailed, t.toasts.tryAgain);
			mutation.reset();
		},
	});

	const hasChanges =
		name.trim() !== boardName ||
		description.trim() !== (boardDescription ?? "") ||
		selectedColor !== (boardColorId ?? "");

	const handleSave = () => {
		if (!name.trim() || !hasChanges) return;
		mutation.mutate();
	};

	useDialogModEnter(handleSave, { enabled: open, role: "row" });

	return (
		<Dialog.Root
			lazyMount
			open={open}
			onOpenChange={(e) => {
				if (e.open) handleOpen();
				else setOpen(false);
			}}
		>
			<Dialog.Trigger asChild>
				<Button {...BOARD_ACTION_BUTTON} colorPalette="teal">
					<Pencil /> {t.editDialog.triggerLabel}
				</Button>
			</Dialog.Trigger>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content>
						<Dialog.Header>
							<Dialog.Title>{t.editDialog.title(boardName)}</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body pb="6" display="grid" gap="5">
							<Box>
								<Field.Root>
									<Field.Label>{t.editDialog.nameLabel}</Field.Label>
									<Input
										placeholder={t.editDialog.namePlaceholder}
										value={name}
										autoFocus
										maxLength={NAME_MAX_CHARS}
										onChange={(e) => {
											setName(e.currentTarget.value.slice(0, NAME_MAX_CHARS));
										}}
									/>
									<Field.HelperText>
										<Span color="fg.muted" textStyle="xs">
											{name.length} / {NAME_MAX_CHARS}
										</Span>
									</Field.HelperText>
								</Field.Root>
							</Box>
							<Separator />
							<Box>
								<Field.Root>
									<Field.Label>{t.editDialog.descLabel}</Field.Label>
									<Textarea
										placeholder={t.editDialog.descPlaceholder}
										value={description}
										maxLength={DESCRIPTION_MAX_CHARS}
										onChange={(e) => {
											setDescription(
												e.currentTarget.value.slice(0, DESCRIPTION_MAX_CHARS),
											);
										}}
									/>
									<Field.HelperText>
										<Span color="fg.muted" textStyle="xs">
											{description.length} / {DESCRIPTION_MAX_CHARS}
										</Span>
									</Field.HelperText>
								</Field.Root>
							</Box>
							<Separator />
							<Box>
								<Text fontSize="sm" fontWeight="medium" mb="3">
									{t.editDialog.colorLabel}
								</Text>
								<SimpleGrid gap={2} columns={{ base: 2, sm: 3 }}>
									{boardColors.length === 0 ? (
										<Text fontSize="sm" color="fg.muted" px={1}>
											{t.editDialog.noColors}
										</Text>
									) : (
										boardColors.map((color) => (
											<CustomColorSwatch
												isActive={color.id === selectedColor}
												key={color.id}
												color={color}
												onSelect={() => setSelectedColor(color.id)}
											/>
										))
									)}
								</SimpleGrid>
							</Box>
						</Dialog.Body>
						<Dialog.Footer gap="3" alignItems="center">
							<VStack align="start" gap="1" me="auto">
								<HotkeyLine
									label={t.editDialog.shortcutSave}
									keys={
										<>
											<Kbd>{modKey}</Kbd>+<Kbd>Enter</Kbd>
										</>
									}
								/>
								<HotkeyLine
									label={t.editDialog.shortcutCancel}
									keys={<Kbd>Esc</Kbd>}
								/>
							</VStack>
							<Dialog.ActionTrigger asChild>
								<Button variant="outline">{t.editDialog.cancelBtn}</Button>
							</Dialog.ActionTrigger>
							<Button
								onClick={handleSave}
								disabled={!name.trim() || !hasChanges || mutation.isPending}
								loading={mutation.isPending}
							>
								{t.editDialog.saveBtn}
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
}

// ─── Clear Board Dialog ───────────────────────────────────────────────────────

function ClearBoardDialog({
	boardId,
	boardName,
	itemCount,
	onSuccess,
}: {
	boardId: string;
	boardName: string;
	itemCount: number;
	onSuccess: () => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.board;
	const modKey = useModKeyLabel();

	const [open, setOpen] = useState(false);
	const [input, setInput] = useState("");
	const queryClient = useQueryClient();
	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;

	const confirmed =
		input.trim().toLowerCase() === t.clearDialog.confirmWord.toLowerCase();

	const mutation = useMutation({
		mutationFn: async () => {
			return await clearBoard(boardId, selectedWorkspaceId ?? "");
		},
		onSuccess: () => {
			const wsId = selectedWorkspaceId;
			if (wsId) {
				queryClient.setQueryData(
					queryKeys.boardSummaries(wsId),
					(old: Array<BoardSummary> = []) =>
						old.map((b) => (b.id === boardId ? { ...b, itemCount: 0 } : b)),
				);
				// Also refreshes the archive, where the items are now.
				invalidateBoardContents(queryClient, wsId, boardId);
			}
			onSuccess();
			setOpen(false);
			setInput("");
			mutation.reset();
		},
		onError: () => {
			errorToast(t.toasts.clearFailed, t.toasts.tryAgain);
			mutation.reset();
		},
	});

	const handleConfirm = () => {
		if (!confirmed) return;
		mutation.mutate();
	};

	useDialogModEnter(handleConfirm, { enabled: open, role: "row" });

	return (
		<Dialog.Root
			role="alertdialog"
			lazyMount
			size={"xl"}
			open={open}
			onOpenChange={(e) => {
				if (!e.open) setInput("");
				setOpen(e.open);
			}}
		>
			<Tooltip content={t.clearDialog.alreadyEmpty} disabled={itemCount > 0}>
				<Dialog.Trigger asChild>
					<Button
						{...BOARD_ACTION_BUTTON}
						colorPalette="orange"
						disabled={itemCount === 0}
					>
						<ArchiveArrowDown /> {t.clearDialog.triggerLabel}
					</Button>
				</Dialog.Trigger>
			</Tooltip>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content maxW="600px">
						<Dialog.Header pb="0">
							<VStack align="start" gap="2" w="full">
								<HStack gap="1.5">
									<Icon color="orange.500" size="sm" flexShrink={0}>
										<ArchiveArrowDown />
									</Icon>
									<Text
										fontSize="xs"
										fontWeight="semibold"
										color="orange.600"
										_dark={{ color: "orange.400" }}
										letterSpacing="widest"
										textTransform="uppercase"
									>
										{t.clearDialog.actionLabel}
									</Text>
								</HStack>
								<Dialog.Title lineHeight="snug" textWrap="pretty" w="full">
									{t.clearDialog.title(boardName)}
								</Dialog.Title>
								<Dialog.Description
									color="fg.muted"
									textWrap="pretty"
									lineHeight="tall"
									w="full"
								>
									{t.clearDialog.body}
								</Dialog.Description>
							</VStack>
						</Dialog.Header>
						<Dialog.Body display="grid" gap="4">
							<Box
								borderWidth="1px"
								borderColor="orange.200"
								_dark={{ borderColor: "orange.700", bg: "orange.900/40" }}
								bg="orange.50"
								rounded="md"
								px="3"
								py="2.5"
								display="flex"
								gap="3"
								alignItems="flex-start"
							>
								<Icon color="orange.500" flexShrink={0}>
									<ArchiveArrowDown />
								</Icon>
								<Box>
									<Box fontWeight="semibold">
										{t.clearDialog.countWillBeArchived(itemCount)}
									</Box>
									<Box color="fg.muted" textWrap="pretty">
										{t.clearDialog.restoreHint}
									</Box>
								</Box>
							</Box>
							<Box display="grid" gap="2">
								<Text fontWeight="medium">
									{t.clearDialog.confirmPrompt}{" "}
									<Text
										as="span"
										fontFamily="mono"
										bg="bg.subtle"
										px="1"
										py="0.5"
										rounded="sm"
										fontSize="sm"
									>
										{t.clearDialog.confirmWord}
									</Text>{" "}
									{t.clearDialog.confirmSuffix}
								</Text>
								<Input
									placeholder={t.clearDialog.confirmWord}
									value={input}
									onChange={(e) => setInput(e.target.value)}
									aria-label={t.clearDialog.clearBoardAriaLabel}
									autoFocus
								/>
								<Text fontSize="xs" color="fg.muted">
									{t.clearDialog.confirmHint}
								</Text>
							</Box>
						</Dialog.Body>
						<Dialog.Footer gap="3" alignItems="center">
							<VStack align="start" gap="1" me="auto">
								<HotkeyLine
									label={t.clearDialog.shortcutConfirm}
									keys={
										<>
											<Kbd>{modKey}</Kbd>+<Kbd>Enter</Kbd>
										</>
									}
								/>
								<HotkeyLine
									label={t.clearDialog.shortcutCancel}
									keys={<Kbd>Esc</Kbd>}
								/>
							</VStack>
							<Dialog.ActionTrigger asChild>
								<Button variant="outline">{t.clearDialog.cancelBtn}</Button>
							</Dialog.ActionTrigger>
							<Button
								disabled={!confirmed || mutation.isPending}
								loading={mutation.isPending}
								colorPalette="orange"
								onClick={handleConfirm}
							>
								<ArchiveArrowDown />
								{t.clearDialog.clearBtn}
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
}

// ─── Delete Board Dialog ──────────────────────────────────────────────────────

function DeleteBoardDialog({
	boardId,
	boardName,
	itemCount,
	onSuccess,
}: {
	boardId: string;
	boardName: string;
	itemCount: number;
	onSuccess: () => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.board;

	const [open, setOpen] = useState(false);
	const queryClient = useQueryClient();
	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;

	const disabled = itemCount > 0;

	const mutation = useMutation({
		mutationFn: async () => {
			return await deleteBoard(boardId, selectedWorkspaceId ?? "");
		},
		onSuccess: () => {
			const wsId = selectedWorkspaceId;
			if (wsId) {
				queryClient.setQueryData(
					queryKeys.boardSummaries(wsId),
					(old: Array<BoardSummary> = []) =>
						old.filter((b) => b.id !== boardId),
				);
				invalidateBoardNames(queryClient, wsId);
			}
			onSuccess();
			setOpen(false);
			mutation.reset();
		},
		onError: (error) => {
			// Refused because someone added an item since the counts were loaded.
			const notEmpty = isHTTPError(error) && error.response.status === 409;
			if (notEmpty && selectedWorkspaceId)
				invalidateBoardContents(queryClient, selectedWorkspaceId, boardId);
			errorToast(
				t.toasts.deleteFailed,
				notEmpty ? t.deleteDialog.requireEmpty : t.toasts.tryAgain,
			);
			mutation.reset();
		},
	});

	return (
		<Dialog.Root
			role="alertdialog"
			lazyMount
			open={open}
			onOpenChange={(e) => setOpen(e.open)}
		>
			<Tooltip
				content={t.deleteDialog.requireEmptyTooltip}
				disabled={!disabled}
			>
				<Dialog.Trigger asChild>
					<Button
						{...BOARD_ACTION_BUTTON}
						colorPalette="red"
						disabled={disabled}
					>
						<Trash2 /> {t.deleteDialog.triggerLabel}
					</Button>
				</Dialog.Trigger>
			</Tooltip>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content maxW="440px">
						<Dialog.Header pb="0">
							<VStack align="start" gap="2" w="full">
								<HStack gap="1.5">
									<Icon color="red.500" size="sm" flexShrink={0}>
										<OctagonAlert />
									</Icon>
									<Text
										fontSize="xs"
										fontWeight="semibold"
										color="red.600"
										_dark={{ color: "red.400" }}
										letterSpacing="widest"
										textTransform="uppercase"
									>
										{t.deleteDialog.destructiveLabel}
									</Text>
								</HStack>
								<Dialog.Title lineHeight="snug" textWrap="pretty" w="full">
									{t.deleteDialog.title(boardName)}
								</Dialog.Title>
								<Dialog.Description
									color="fg.muted"
									textWrap="pretty"
									lineHeight="tall"
									w="full"
								>
									{t.deleteDialog.body}
								</Dialog.Description>
							</VStack>
						</Dialog.Header>
						<Dialog.Body>
							<Box
								borderWidth="1px"
								borderColor="red.100"
								_dark={{ borderColor: "red.700", bg: "red.900/40" }}
								bg="red.50"
								rounded="md"
								px="3"
								py="2.5"
								display="flex"
								gap="3"
								alignItems="flex-start"
							>
								<Icon color="red.500" flexShrink={0} mt="0.5">
									<Trash2 />
								</Icon>
								<Box>
									<Box fontWeight="semibold">
										{t.deleteDialog.bulletRemoved}
									</Box>
									<Box color="fg.muted" textWrap="pretty">
										{t.deleteDialog.requireEmpty}
									</Box>
								</Box>
							</Box>
						</Dialog.Body>
						<Dialog.Footer gap="3">
							<Dialog.ActionTrigger asChild>
								<Button variant="outline">{t.deleteDialog.cancelBtn}</Button>
							</Dialog.ActionTrigger>
							<Button
								colorPalette="red"
								loading={mutation.isPending}
								disabled={mutation.isPending}
								onClick={() => mutation.mutate()}
							>
								<Trash2 />
								{t.deleteDialog.deleteBtn}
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
}

// ─── Settings Section ─────────────────────────────────────────────────────────

function SettingsSection({
	title,
	description,
	children,
}: {
	title: string;
	description?: string;
	children: ReactNode;
}) {
	return (
		<Box w="full" py="8">
			<VStack align="start" gap="1" mb="6">
				<Heading size="sm">{title}</Heading>
				{description && (
					<Text fontSize="sm" color="fg.muted">
						{description}
					</Text>
				)}
			</VStack>
			{children}
		</Box>
	);
}

// ─── Board Actions ────────────────────────────────────────────────────────────

/** Every board with what can be done to it, and a search over them. */
function BoardActions({
	boards,
	readOnly,
}: {
	boards: Array<BoardSummary>;
	readOnly: boolean;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.board;
	const [search, setSearch] = useState("");
	const [filteredBoards, setFilteredBoards] = useState(boards);

	// Also when the boards change, so one that is edited, moved or deleted
	// during a search doesn't stay as it was.
	useEffect(() => {
		setFilteredBoards(filterBoards(boards, search, locale));
	}, [boards, search, locale]);

	return (
		<Flex p="1" my="4" direction="column" gap="2">
			<Flex align="center" gap="3" wrap="wrap" mb="2">
				<Heading size="sm">{t.actions.heading}</Heading>
				{boards.length > 0 && (
					<InputGroup
						flex="1 1 14rem"
						maxW={{ sm: "sm" }}
						startElement={<Search size={16} />}
						endElement={
							search ? (
								<CloseButton
									size="xs"
									me="-2"
									aria-label={t.actions.clearSearch}
									onClick={() => setSearch("")}
								/>
							) : undefined
						}
					>
						<Input
							enterKeyHint="search"
							value={search}
							placeholder={t.actions.searchPlaceholder}
							aria-label={t.actions.searchPlaceholder}
							onChange={(event) => setSearch(event.currentTarget.value)}
						/>
					</InputGroup>
				)}
				{!readOnly && (
					<Box ms="auto">
						<NewBoardDialog />
					</Box>
				)}
			</Flex>

			<Flex as="ul" listStyleType="none" direction="column" gap="2">
				{filteredBoards.map((board) => (
					<Flex
						as="li"
						key={board.id}
						align="center"
						gap="3"
						wrap="wrap"
						p="2"
						borderWidth="1px"
						borderColor={board.boardColor?.hexCode}
						rounded="md"
					>
						<VStack align="start" gap="1" flex="1 1 12rem" minW="0">
							<Flex align="center" fontSize="md">
								{board.boardColor && (
									<ColorSwatch
										value={board.boardColor.hexCode}
										// The search looks for this name too.
										title={colorLabel(board.boardColor.name, locale)}
										boxSize="4"
										me="2"
										rounded="sm"
										flexShrink="0"
									/>
								)}
								<Span overflowWrap="anywhere">{board.name}</Span>
							</Flex>
							{board.description && (
								<Text fontSize="sm" color="fg.muted" overflowWrap="anywhere">
									{board.description}
								</Text>
							)}
						</VStack>
						{!readOnly && (
							<ButtonGroup role="group" aria-label={board.name} wrap="wrap">
								<EditBoardDialog
									boardId={board.id}
									boardName={board.name}
									boardDescription={board.description}
									boardColorId={board.boardColor?.id ?? null}
									onSuccess={() =>
										successToast(t.toasts.updated, t.toasts.updatedDesc)
									}
								/>
								<ClearBoardDialog
									boardId={board.id}
									boardName={board.name}
									itemCount={board.itemCount}
									onSuccess={() =>
										successToast(
											t.toasts.cleared,
											t.toasts.clearedDesc(board.itemCount),
										)
									}
								/>
								<DeleteBoardDialog
									boardId={board.id}
									boardName={board.name}
									itemCount={board.itemCount}
									onSuccess={() =>
										successToast(
											t.toasts.deleted,
											t.toasts.deletedDesc(board.name),
										)
									}
								/>
							</ButtonGroup>
						)}
					</Flex>
				))}
			</Flex>

			{/* Always there, so screen readers announce the text when it appears. */}
			<Text role="status" fontSize="sm" color="fg.muted">
				{/* Only during a search: the first board of a workspace reaches
				    filteredBoards a render after boards. */}
				{boards.length > 0 && search.trim() && filteredBoards.length === 0
					? t.actions.noMatches
					: null}
			</Text>
			{readOnly && (
				<Text fontSize="sm" color="fg.muted">
					{t.adminOnlyHint}
				</Text>
			)}
		</Flex>
	);
}

export function ManageBoards() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.board;
	const queryClient = useQueryClient();

	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const selectedWorkspace = useSelectedWorkspace();
	const { readOnly } = useWorkspaceBoardManagementAccess(
		selectedWorkspace ?? undefined,
	);

	const { isPending: workspacePending, isError: workspaceError } = useQuery(
		userWorkspacesQuery(true),
	);

	const {
		boards: savedBoards = NO_BOARDS,
		pending: boardPending,
		error: isError,
	} = useBoardSummaries(selectedWorkspaceId);

	// Shown until the move is saved and the boards are read again, or it fails.
	// In state, not in the query cache: TanStack Query tells its subscribers in
	// a later microtask, so a dropped board would jump back first.
	const [unsavedMove, setUnsavedMove] = useState<BoardMove | null>(null);
	const boards =
		unsavedMove === null
			? savedBoards
			: withBoardMoved(savedBoards, unsavedMove);

	const mutation = useMutation({
		// In order: a board can be moved again before its last move is saved.
		scope: { id: "moveBoard" },
		// The workspace comes with the move: another one may be selected by the
		// time a move that waited is sent.
		mutationFn: async ({
			afterBoardId,
			boardId,
			workspaceId,
		}: BoardMove & { workspaceId: string }) => {
			return await moveBoard(boardId, afterBoardId, workspaceId);
		},
		// ky already retries the PUT.
		onSuccess: async (_, { workspaceId }) => {
			await queryClient.invalidateQueries({
				queryKey: queryKeys.boardSummaries(workspaceId),
			});
			invalidateBoardNames(queryClient, workspaceId);
			successToast(t.toasts.moved, t.toasts.movedDesc);
		},

		onError: () => {
			errorToast(t.toasts.moveFailed, t.toasts.tryAgain);
		},
	});

	if (workspacePending) {
		return <SimpleLoader text={t.loading} />;
	}

	if (isError || workspaceError)
		return <DefaultError showRetry={true} message={t.loadFailed} />;

	const handleMove = (move: BoardMove) => {
		if (selectedWorkspaceId === undefined) return;
		setUnsavedMove(move);
		mutation.mutate(
			{ ...move, workspaceId: selectedWorkspaceId },
			{ onSettled: () => setUnsavedMove(null) },
		);
	};

	return (
		<Box w="full" maxW="100%">
			<VStack align="start" gap="1" mb="2">
				<HStack gap="2.5" align="baseline" flexWrap="wrap">
					<Heading size="xl" fontWeight="semibold" letterSpacing="tight">
						{t.pageTitle}
					</Heading>
				</HStack>
				<Text color="fg.muted" fontSize="sm">
					{t.pageDesc}
				</Text>
			</VStack>

			<Separator mt="3" mb="0" />

			<SettingsSection
				title={t.layout.heading}
				description={
					readOnly || boards.length === 0 ? undefined : t.layout.subheading
				}
			>
				{boardPending ? (
					<Skeleton h="56" />
				) : (
					<LayoutEditor
						boards={boards}
						boardsReadOnly={readOnly}
						savingBoardId={unsavedMove?.boardId ?? null}
						onMove={handleMove}
					/>
				)}
			</SettingsSection>

			<Separator />

			{boardPending ? (
				<Skeleton h="56" my="8" />
			) : (
				<BoardActions
					// A new search in every workspace.
					key={selectedWorkspaceId}
					boards={boards}
					readOnly={readOnly}
				/>
			)}
		</Box>
	);
}
