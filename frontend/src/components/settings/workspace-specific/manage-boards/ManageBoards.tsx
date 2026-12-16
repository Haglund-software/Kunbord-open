import {
	Box,
	Button,
	CloseButton,
	ColorSwatch,
	Dialog,
	Field,
	Heading,
	HStack,
	Icon,
	IconButton,
	Input,
	Kbd,
	Portal,
	Separator,
	SimpleGrid,
	Span,
	Spinner,
	Table,
	Text,
	Textarea,
	VStack,
} from "@chakra-ui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import {
	ArrowDown,
	ArrowUp,
	Eraser,
	OctagonAlert,
	Pencil,
	PlusCircle,
	Trash2,
} from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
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
import { useAuth } from "@/lib/auth/session";
import type { BoardSummary } from "@/lib/types/board";
import { DEFAULT_USER_PREFERENCES } from "@/lib/types/userPreferences";
import {
	SelectedWorkspaceIdAtom,
	useSelectedWorkspace,
} from "@/lib/workspace/selectedWorkspace";
import {
	invalidateBoards,
	queryKeys,
	userPreferencesQuery,
	userWorkspacesQuery,
} from "@/queries";
import { useBoardSummaries } from "@/utils/hooks/useBoardSummaries";
import { useWorkspaceBoardManagementAccess } from "@/utils/hooks/useWorkspaceBoardManagementAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";

const NAME_MAX_CHARS = 20;
const DESCRIPTION_MAX_CHARS = 100;

function errorToast(title: string, description?: string) {
	toaster.create({ title, description, type: "error", closable: true });
}

function successToast(title: string, description?: string) {
	toaster.create({ title, description, type: "success", closable: true });
}

function NewBoardDialog({ readOnly = false }: { readOnly?: boolean }) {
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
				invalidateBoards(queryClient, wsId);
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

	if (readOnly) return null;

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
								<SimpleGrid gap={2} columns={3}>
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
	readOnly = false,
}: {
	boardId: string;
	boardName: string;
	boardDescription?: string;
	boardColorId: string | null;
	onSuccess: () => void;
	readOnly?: boolean;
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
				invalidateBoards(queryClient, wsId);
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

	if (readOnly) return null;

	return (
		<Dialog.Root
			lazyMount
			open={open}
			onOpenChange={(e) => {
				if (e.open) handleOpen();
				else setOpen(false);
			}}
		>
			<Tooltip content={t.editDialog.editTooltip}>
				<Dialog.Trigger asChild>
					<IconButton
						size={{ mdDown: "sm", md: "md", xl: "lg" }}
						variant="ghost"
						colorPalette="teal"
						aria-label={t.editDialog.editTooltip}
					>
						<Pencil />
					</IconButton>
				</Dialog.Trigger>
			</Tooltip>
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
								<SimpleGrid gap={2} columns={3}>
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
	readOnly = false,
}: {
	boardId: string;
	boardName: string;
	itemCount: number;
	onSuccess: () => void;
	readOnly?: boolean;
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
				invalidateBoards(queryClient, wsId);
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

	if (readOnly) return null;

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
			<Tooltip
				content={
					itemCount === 0
						? t.clearDialog.alreadyEmpty
						: t.clearDialog.triggerLabel
				}
			>
				<Dialog.Trigger asChild>
					<IconButton
						size={{ mdDown: "sm", md: "md", xl: "lg" }}
						variant="ghost"
						colorPalette="orange"
						aria-label={t.clearDialog.triggerLabel}
						disabled={itemCount === 0}
					>
						<Eraser />
					</IconButton>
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
										<OctagonAlert />
									</Icon>
									<Text
										fontSize="xs"
										fontWeight="semibold"
										color="orange.600"
										_dark={{ color: "orange.400" }}
										letterSpacing="widest"
										textTransform="uppercase"
									>
										{t.clearDialog.destructiveLabel}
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
									<Trash2 />
								</Icon>
								<Box>
									<Box fontWeight="semibold">
										{t.clearDialog.countWillBeErased(itemCount)}
									</Box>
									<Box color="fg.muted" textWrap="pretty">
										{t.clearDialog.noUndo}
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
								<Eraser />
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
	readOnly = false,
}: {
	boardId: string;
	boardName: string;
	itemCount: number;
	onSuccess: () => void;
	readOnly?: boolean;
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
				invalidateBoards(queryClient, wsId);
			}
			onSuccess();
			setOpen(false);
			mutation.reset();
		},
		onError: () => {
			errorToast(t.toasts.deleteFailed, t.toasts.tryAgain);
			mutation.reset();
		},
	});

	if (readOnly) return null;

	return (
		<Dialog.Root
			role="alertdialog"
			lazyMount
			open={open}
			onOpenChange={(e) => setOpen(e.open)}
		>
			<Tooltip
				content={
					disabled
						? t.deleteDialog.requireEmptyTooltip
						: t.deleteDialog.deleteTooltip
				}
			>
				<Dialog.Trigger asChild>
					<IconButton
						size={{ mdDown: "sm", md: "md", xl: "lg" }}
						variant="ghost"
						colorPalette="red"
						aria-label={t.deleteDialog.deleteTooltip}
						disabled={disabled}
					>
						<Trash2 />
					</IconButton>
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
	action,
	children,
}: {
	title: string;
	description?: string;
	action?: ReactNode;
	children?: ReactNode;
}) {
	return (
		<Box w="full" py="8">
			<HStack align="flex-end" mb="6" gap="3" flexWrap="wrap">
				<VStack align="start" gap="1" flex="1" minW="0">
					<Heading size="sm">{title}</Heading>
					{description && (
						<Text fontSize="sm" color="fg.muted">
							{description}
						</Text>
					)}
				</VStack>
				{action}
			</HStack>
			{children}
		</Box>
	);
}

interface BoardTableProps {
	boardDetails: Array<BoardSummary> | undefined;
	isPending: boolean;
	highlightedBoardId: string | null;
	setHighlightedBoardId: (id: string | null) => void;
	showItemCount: boolean;
	readOnly: boolean;
	mutation: {
		isPending: boolean;
		mutate: (args: { boardId: string; afterBoardId: string | null }) => void;
	};
}
function BoardTables({
	boardDetails,
	isPending,
	highlightedBoardId,
	setHighlightedBoardId,
	showItemCount,
	readOnly,
	mutation,
}: BoardTableProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.board;
	return (
		<SettingsSection
			title={t.table.heading}
			description={t.table.subheading}
			action={<NewBoardDialog readOnly={readOnly} />}
		>
			<style>{`
            @keyframes boardRowHighlight {
              0%   { background-color: transparent; }
              20%  { background-color: rgba(147, 197, 253, 0.25); }
              70%  { background-color: rgba(147, 197, 253, 0.25); }
              100% { background-color: transparent; }
            }
          `}</style>
			<Table.ScrollArea w="full" maxW="100%">
				<Table.Root
					rounded={"sm"}
					variant="outline"
					size="sm"
					w="full"
					minW="40rem"
					showColumnBorder
				>
					<Table.Header>
						<Table.Row>
							<Table.ColumnHeader w="8" color="fg.muted">
								{t.table.colNum}
							</Table.ColumnHeader>
							<Table.ColumnHeader>{t.table.colName}</Table.ColumnHeader>
							<Table.ColumnHeader>{t.table.colDesc}</Table.ColumnHeader>
							<Table.ColumnHeader>{t.table.colColor}</Table.ColumnHeader>
							<Table.ColumnHeader textAlign="end">
								{t.table.colItems}
							</Table.ColumnHeader>
							<Table.ColumnHeader textAlign="end">
								{t.table.colActions}
							</Table.ColumnHeader>
						</Table.Row>
					</Table.Header>

					<Table.Body>
						{isPending ? (
							<Table.Row>
								<Table.Cell colSpan={6} textAlign="center" py="8">
									<HStack justify="center" gap="2" color="fg/80">
										<Spinner size="sm" />
										<Text fontSize="sm">{t.table.loadingBoards}</Text>
									</HStack>
								</Table.Cell>
							</Table.Row>
						) : (
							(boardDetails ?? []).map((board, i, boardList) => (
								<Table.Row
									key={board.id}
									style={
										highlightedBoardId === board.id
											? { animation: "boardRowHighlight 900ms ease-in-out" }
											: undefined
									}
									onAnimationEnd={
										highlightedBoardId === board.id
											? () => setHighlightedBoardId(null)
											: undefined
									}
								>
									<Table.Cell color="fg/75">{i + 1}</Table.Cell>
									<Table.Cell fontWeight="medium">{board.name}</Table.Cell>
									<Table.Cell maxW="xs">
										{board.description ? (
											<Tooltip
												content={board.description}
												disabled={board.description.length < 55}
												openDelay={300}
												showArrow
												contentProps={{ maxW: "72", textWrap: "wrap" }}
											>
												<Text
													color="fg/90"
													lineClamp={1}
													cursor={
														board.description.length >= 55 ? "help" : undefined
													}
												>
													{board.description}
												</Text>
											</Tooltip>
										) : (
											<Text color="fg.subtle" fontStyle="italic">
												—
											</Text>
										)}
									</Table.Cell>

									<Table.Cell textAlign={"center"}>
										<HStack hideBelow={"md"} gap="2">
											<ColorSwatch
												value={board.boardColor?.hexCode ?? ""}
												boxSize="4"
												rounded="sm"
												flexShrink="0"
											/>
											<Text fontSize="xs" color="fg/80" letterSpacing="wide">
												{board.boardColor?.name}
											</Text>
										</HStack>
										<HStack textAlign={"end"} hideFrom={"md"} gap="0">
											<ColorSwatch
												value={board.boardColor?.hexCode ?? ""}
												boxSize="4"
												rounded="sm"
												w={"full"}
											/>
										</HStack>
									</Table.Cell>
									<Table.Cell textAlign="end" color="fg.muted">
										{showItemCount ? board.itemCount : "—"}
									</Table.Cell>

									<Table.Cell textAlign="end">
										<HStack gap="1" justify="flex-end">
											<EditBoardDialog
												boardId={board.id}
												boardName={board.name}
												boardDescription={board.description}
												boardColorId={board.boardColor?.id ?? null}
												readOnly={readOnly}
												onSuccess={() =>
													successToast(t.toasts.updated, t.toasts.updatedDesc)
												}
											/>
											<ClearBoardDialog
												boardId={board.id}
												boardName={board.name}
												itemCount={board.itemCount}
												readOnly={readOnly}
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
												readOnly={readOnly}
												onSuccess={() =>
													successToast(
														t.toasts.deleted,
														t.toasts.deletedDesc(board.name),
													)
												}
											/>
											<Tooltip
												content={t.table.moveUp}
												openDelay={400}
												showArrow
											>
												<IconButton
													size={{ mdDown: "sm", md: "md", xl: "lg" }}
													variant="ghost"
													aria-label={t.table.moveUp}
													disabled={readOnly || i === 0 || mutation.isPending}
													onClick={() =>
														mutation.mutate({
															boardId: board.id,
															afterBoardId: boardDetails?.[i - 2]?.id ?? null,
														})
													}
												>
													<ArrowUp />
												</IconButton>
											</Tooltip>
											<Tooltip
												content={t.table.moveDown}
												openDelay={400}
												showArrow
											>
												<IconButton
													size={{ mdDown: "sm", md: "md", xl: "lg" }}
													variant="ghost"
													aria-label={t.table.moveDown}
													disabled={
														readOnly ||
														i === boardList.length - 1 ||
														mutation.isPending
													}
													onClick={() =>
														mutation.mutate({
															boardId: board.id,
															afterBoardId: boardDetails?.[i + 1]?.id ?? null,
														})
													}
												>
													<ArrowDown />
												</IconButton>
											</Tooltip>
										</HStack>
									</Table.Cell>
								</Table.Row>
							))
						)}
					</Table.Body>
				</Table.Root>
			</Table.ScrollArea>
			{readOnly && (
				<Text color="fg.muted" fontSize="sm" mt="4">
					{t.adminOnlyHint}
				</Text>
			)}
		</SettingsSection>
	);
}

export function ManageBoards() {
	const { userId } = useAuth();
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.board;
	const queryClient = useQueryClient();
	const [highlightedBoardId, setHighlightedBoardId] = useState<string | null>(
		null,
	);

	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const selectedWorkspace = useSelectedWorkspace();
	const { readOnly } = useWorkspaceBoardManagementAccess(
		selectedWorkspace ?? undefined,
	);

	const { isPending: workspacePending, isError: workspaceError } = useQuery(
		userWorkspacesQuery(true),
	);

	const { data: userPreferences } = useQuery(
		userPreferencesQuery(userId, true),
	);
	const showItemCount =
		userPreferences?.showItemCount ?? DEFAULT_USER_PREFERENCES.showItemCount;

	const {
		boards: boardDetails,
		pending: boardPending,
		error: isError,
	} = useBoardSummaries(selectedWorkspaceId);

	const mutation = useMutation({
		mutationFn: async ({
			afterBoardId,
			boardId,
		}: {
			afterBoardId: string | null;
			boardId: string;
		}) => {
			return await moveBoard(boardId, afterBoardId, selectedWorkspaceId ?? "");
		},
		// ky already retries the PUT.
		onSuccess: async (_, { boardId }) => {
			const wsId = selectedWorkspaceId;
			if (wsId) {
				await queryClient.invalidateQueries({
					queryKey: queryKeys.boardSummaries(wsId),
				});
				invalidateBoards(queryClient, wsId);
			}
			successToast(t.toasts.moved, t.toasts.movedDesc);
			setHighlightedBoardId(boardId);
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

			<Separator mt="8" />

			<BoardTables
				boardDetails={boardDetails}
				isPending={boardPending}
				highlightedBoardId={highlightedBoardId}
				setHighlightedBoardId={setHighlightedBoardId}
				showItemCount={showItemCount}
				readOnly={readOnly}
				mutation={mutation}
			/>
		</Box>
	);
}
