import {
	Badge,
	Box,
	Button,
	Card,
	CloseButton,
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
	Text,
	VStack,
} from "@chakra-ui/react";
import { Flex } from "@chakra-ui/react/flex";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { isHTTPError } from "ky";
import { Check, OctagonAlert, Pencil, PlusCircle, Trash2 } from "lucide-react";
import { useState } from "react";
import { createWorkspace, deleteWorkspace, renameWorkspace } from "@/api";
import {
	HotkeyLine,
	useDialogModEnter,
	useModKeyLabel,
} from "@/components/ui/common/HotkeyLine";
import { toaster } from "@/components/ui/common/toaster";
import { Tooltip } from "@/components/ui/common/tooltip";
import { WorkspacePublicityRow } from "@/components/ui/workspace/WorkspacePublicityRow";
import { WorkspaceStatusBadges } from "@/components/ui/workspace/WorkspaceStatusBadges";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import type { Workspace } from "@/lib/types/workspace";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import {
	mergeWorkspaceInCache,
	queryKeys,
	removeWorkspaceBoardCaches,
} from "@/queries";
import { useBoardSummaries } from "@/utils/hooks/useBoardSummaries";
import { useWorkspaceAttributeManagementAccess } from "@/utils/hooks/useWorkspaceAttributeManagementAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";

const WORKSPACE_NAME_MAX = 50;

function errorToast(title: string, description?: string) {
	toaster.create({ title, description, type: "error", closable: true });
}

function successToast(title: string, description?: string) {
	toaster.create({ title, description, type: "success", closable: true });
}

// ─── New Workspace Dialog ─────────────────────────────────────────────────────

function NewWorkspaceDialog({ canCreate }: { canCreate: boolean }) {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const queryClient = useQueryClient();
	const setSelectedId = useSetAtom(SelectedWorkspaceIdAtom);
	const locale = useAtom(LocaleAtom)[0];
	const t = translations[locale].settings.workspace.manager;
	const modKey = useModKeyLabel();

	const mutation = useMutation({
		mutationFn: async (newName: string) => {
			return await createWorkspace(newName);
		},
		onSuccess: (result) => {
			queryClient.setQueryData(
				queryKeys.userWorkspaces,
				(old: Array<Workspace> = []) => [...old, result],
			);
			removeWorkspaceBoardCaches(queryClient, result.id);
			void queryClient.invalidateQueries({
				queryKey: queryKeys.workspaceSettings(result.id),
			});
			setSelectedId(result.id);
			successToast(t.toasts.created, result.name);
			handleClose();
			mutation.reset();
		},
		onError: (error) => {
			if (isHTTPError(error) && error.response.status === 403) {
				// No longer allowed since the session was loaded; the new one disables the button.
				errorToast(t.toasts.createFailed, t.createNotAllowed);
				handleClose();
				void queryClient.invalidateQueries({ queryKey: queryKeys.session });
			} else {
				errorToast(t.toasts.createFailed, t.toasts.tryAgain);
			}
			mutation.reset();
		},
	});

	const handleClose = () => {
		setOpen(false);
		setName("");
	};

	const handleCreate = () => {
		const trimmed = name.trim();
		if (!trimmed) return;
		mutation.mutate(trimmed);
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
			<Tooltip content={t.createTooltip} disabled={!canCreate}>
				<Box as="span" display="inline-flex">
					<Dialog.Trigger asChild>
						<Button
							disabled={!canCreate}
							placeSelf={"end"}
							justifyContent="flex-end"
							color={"fg/85"}
							size={{ mdDown: "sm", base: "md" }}
							variant="outline"
						>
							<PlusCircle />
							{t.newWorkspace}
						</Button>
					</Dialog.Trigger>
				</Box>
			</Tooltip>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content maxW="lg" mx="4" minW={0}>
						<Dialog.Header>
							<Dialog.Title>{t.newWorkspaceTitle}</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body pb="6">
							<Field.Root>
								<Field.Label>{t.nameLabel}</Field.Label>
								<Input
									placeholder={t.namePlaceholder}
									value={name}
									autoFocus
									maxLength={WORKSPACE_NAME_MAX}
									onChange={(e) =>
										setName(e.currentTarget.value.slice(0, WORKSPACE_NAME_MAX))
									}
								/>
								<Field.HelperText>
									<Span color="fg.muted" textStyle="xs">
										{name.length} / {WORKSPACE_NAME_MAX}
									</Span>
								</Field.HelperText>
							</Field.Root>
						</Dialog.Body>
						<Dialog.Footer gap="3" alignItems="center" flexWrap="wrap">
							<VStack align="start" gap="1" me="auto" hideBelow="sm">
								<HotkeyLine
									label={t.shortcutCreate}
									keys={
										<>
											<Kbd>{modKey}</Kbd>+<Kbd>Enter</Kbd>
										</>
									}
								/>
								<HotkeyLine label={t.shortcutCancel} keys={<Kbd>Esc</Kbd>} />
							</VStack>
							<Dialog.ActionTrigger asChild>
								<Button variant="outline">{t.cancelBtn}</Button>
							</Dialog.ActionTrigger>
							<Button
								onClick={handleCreate}
								disabled={!name.trim() || mutation.isPending}
								loading={mutation.isPending}
							>
								{t.createBtn}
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

// ─── Rename Workspace Dialog ──────────────────────────────────────────────────

function RenameWorkspaceDialog({
	workspace,
	readOnly = false,
}: {
	workspace: Workspace;
	readOnly?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const queryClient = useQueryClient();
	const locale = useAtom(LocaleAtom)[0];
	const t = translations[locale].settings.workspace.manager;
	const modKey = useModKeyLabel();

	const handleOpen = () => {
		setName(workspace.name);
		setOpen(true);
	};

	const mutation = useMutation({
		mutationFn: async (newName: string) => {
			return renameWorkspace(workspace.id, newName);
		},
		onSuccess: (result) => {
			mergeWorkspaceInCache(queryClient, workspace.id, result);
			successToast(t.toasts.renamed, result.name);
			setOpen(false);
			mutation.reset();
		},
		onError: () => {
			errorToast(t.toasts.renameFailed, t.toasts.tryAgain);
			mutation.reset();
		},
	});

	const hasChanges = name.trim() !== workspace.name;

	const handleSave = () => {
		const trimmed = name.trim();
		if (!trimmed || !hasChanges) return;
		mutation.mutate(trimmed);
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
			<Tooltip content={t.renameTooltip}>
				<Dialog.Trigger asChild>
					<IconButton
						size={{ mdDown: "sm", md: "md", xl: "lg" }}
						variant="ghost"
						colorPalette="teal"
						aria-label={t.renameTooltip}
					>
						<Pencil />
					</IconButton>
				</Dialog.Trigger>
			</Tooltip>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content maxW="lg" mx="4" minW={0}>
						<Dialog.Header>
							<Dialog.Title
								lineHeight="snug"
								textWrap="pretty"
								minW={0}
								overflowWrap="anywhere"
							>
								{t.renameWorkspaceTitle.replace("{{name}}", workspace.name)}
							</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body pb="6">
							<Field.Root>
								<Field.Label>{t.nameLabel}</Field.Label>
								<Input
									value={name}
									autoFocus
									maxLength={WORKSPACE_NAME_MAX}
									onChange={(e) =>
										setName(e.currentTarget.value.slice(0, WORKSPACE_NAME_MAX))
									}
								/>
								<Field.HelperText>
									<Span color="fg.muted" textStyle="xs">
										{name.length} / {WORKSPACE_NAME_MAX}
									</Span>
								</Field.HelperText>
							</Field.Root>
						</Dialog.Body>
						<Dialog.Footer gap="3" alignItems="center" flexWrap="wrap">
							<VStack align="start" gap="1" me="auto" hideBelow="sm">
								<HotkeyLine
									label={t.shortcutSave}
									keys={
										<>
											<Kbd>{modKey}</Kbd>+<Kbd>Enter</Kbd>
										</>
									}
								/>
								<HotkeyLine label={t.shortcutCancel} keys={<Kbd>Esc</Kbd>} />
							</VStack>
							<Dialog.ActionTrigger asChild>
								<Button variant="outline">{t.cancelBtn}</Button>
							</Dialog.ActionTrigger>
							<Button
								onClick={handleSave}
								disabled={!name.trim() || !hasChanges || mutation.isPending}
								loading={mutation.isPending}
							>
								{t.saveBtn}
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

// ─── Delete Workspace Dialog ──────────────────────────────────────────────────

function DeleteWorkspaceDialog({
	workspace,
	isOnlyWorkspace,
	readOnly = false,
}: {
	workspace: Workspace;
	isOnlyWorkspace: boolean;
	readOnly?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const [input, setInput] = useState("");
	const queryClient = useQueryClient();
	const [selectedId, setSelectedId] = useAtom(SelectedWorkspaceIdAtom);
	const locale = useAtom(LocaleAtom)[0];
	const t = translations[locale].settings.workspace.manager;
	const modKey = useModKeyLabel();

	const confirmed =
		input.trim().toLowerCase() === t.confirmWord.trim().toLowerCase();

	const mutation = useMutation({
		mutationFn: async () => {
			await deleteWorkspace(workspace.id);
		},
		onSuccess: () => {
			const current =
				queryClient.getQueryData<Array<Workspace>>(queryKeys.userWorkspaces) ??
				[];
			const remaining = current.filter((w) => w.id !== workspace.id);
			queryClient.setQueryData(queryKeys.userWorkspaces, remaining);
			if (selectedId === workspace.id) {
				setSelectedId(remaining[0]?.id ?? null);
			}
			successToast(t.toasts.deleted, t.toasts.deletedDesc(workspace.name));
			setOpen(false);
			setInput("");
			mutation.reset();
		},
		onError: () => {
			errorToast(t.toasts.deleteFailed, t.toasts.tryAgain);
			mutation.reset();
		},
	});

	const handleConfirm = () => {
		if (!confirmed) return;
		mutation.mutate();
	};

	useDialogModEnter(
		() => {
			if (confirmed) handleConfirm();
		},
		{ enabled: open, role: "row" },
	);

	if (readOnly) return null;

	return (
		<Dialog.Root
			role="alertdialog"
			lazyMount
			open={open}
			onOpenChange={(e) => {
				if (!e.open) setInput("");
				setOpen(e.open);
			}}
		>
			<Tooltip
				content={isOnlyWorkspace ? t.cannotDeleteOnlyTooltip : t.deleteTooltip}
			>
				<Dialog.Trigger asChild>
					<IconButton
						size={{ mdDown: "sm", md: "md", xl: "lg" }}
						variant="ghost"
						colorPalette="red"
						aria-label={t.deleteBtn}
						disabled={isOnlyWorkspace}
					>
						<Trash2 />
					</IconButton>
				</Dialog.Trigger>
			</Tooltip>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content maxW="560px" mx="4" minW={0}>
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
										{t.destructiveLabel}
									</Text>
								</HStack>
								<Dialog.Title
									lineHeight="snug"
									textWrap="pretty"
									w="full"
									minW={0}
									overflowWrap="anywhere"
								>
									{t.deleteWorkspaceTitle.replace("{{name}}", workspace.name)}
								</Dialog.Title>
								<Dialog.Description
									color="fg.muted"
									textWrap="pretty"
									lineHeight="tall"
									w="full"
								>
									{t.deleteDescription}
								</Dialog.Description>
							</VStack>
						</Dialog.Header>
						<Dialog.Body display="grid" gap="4">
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
									<Box fontWeight="semibold">{t.deleteWarningTitle}</Box>
									<Box color="fg.muted" textWrap="pretty">
										{t.deleteWarningBody}
									</Box>
								</Box>
							</Box>
							<Box display="grid" gap="2">
								<Text fontWeight="medium">
									{t.confirmPrompt}{" "}
									<Text
										as="span"
										fontFamily="mono"
										bg="bg.subtle"
										px="1"
										py="0.5"
										rounded="sm"
										fontSize="sm"
									>
										{t.confirmWord}
									</Text>{" "}
									{t.confirmSuffix}
								</Text>
								<Input
									placeholder={t.confirmWord}
									value={input}
									onChange={(e) => setInput(e.target.value)}
									aria-label={`${t.confirmPrompt} ${t.confirmWord} ${t.confirmSuffix}`}
									autoFocus
								/>
								<Text fontSize="xs" color="fg.muted">
									{t.confirmHint}
								</Text>
							</Box>
						</Dialog.Body>
						<Dialog.Footer gap="3" alignItems="center" flexWrap="wrap">
							<VStack align="start" gap="1" me="auto" hideBelow="sm">
								<HotkeyLine
									label={t.shortcutDelete}
									keys={
										<>
											<Kbd>{modKey}</Kbd>+<Kbd>Enter</Kbd>
										</>
									}
								/>
								<HotkeyLine label={t.shortcutCancel} keys={<Kbd>Esc</Kbd>} />
							</VStack>
							<HStack
								gap="3"
								flexWrap="wrap"
								justify="flex-end"
								w={{ base: "full", sm: "auto" }}
							>
								<Dialog.ActionTrigger asChild>
									<Button variant="outline">{t.cancelBtn}</Button>
								</Dialog.ActionTrigger>
								<Button
									colorPalette="red"
									disabled={!confirmed || mutation.isPending}
									loading={mutation.isPending}
									onClick={handleConfirm}
								>
									<Trash2 />
									{t.deleteBtn}
								</Button>
							</HStack>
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

// ─── Workspace Card ────────────────────────────────────────────────────────

function WorkspaceCountRow({ label, value }: { label: string; value: string }) {
	return (
		<HStack gap="0" fontSize={{ base: "xs", md: "sm" }}>
			<Text color="fg">{label}</Text>
			<Badge
				variant="outline"
				colorPalette="gray"
				fontSize={{ base: "xs", md: "sm" }}
				ms={"2"}
				color="fg.info"
				fontWeight="medium"
				minW="1.5rem"
				justifyContent="center"
			>
				{value}
			</Badge>
		</HStack>
	);
}

const WorkspaceCard = ({
	workspace,
	isOnlyWorkspace,
}: {
	workspace: Workspace;
	isOnlyWorkspace: boolean;
}) => {
	const locale = useAtom(LocaleAtom)[0];
	const t = translations[locale].settings.workspace.manager;
	const {
		boards: boardDetails,
		pending: boardDetailsLoading,
		error: boardDetailsError,
	} = useBoardSummaries(workspace.id);
	const itemCount = boardDetails?.reduce(
		(total, board) => total + board.itemCount,
		0,
	);
	const itemCountValue = boardDetailsLoading
		? "…"
		: boardDetailsError || itemCount == null
			? "—"
			: `${itemCount}`;

	const { readOnly } = useWorkspaceAttributeManagementAccess(workspace);
	const isActive = useAtomValue(SelectedWorkspaceIdAtom) === workspace.id;

	return (
		<Card.Root
			bg={isActive ? "bg.info/50" : "bg.subtle"}
			color="fg"
			variant={"elevated"}
			size="sm"
			px="1"
		>
			<Card.Header>
				<Flex
					direction={{ base: "column", sm: "row" }}
					gap={{ base: "2", sm: "3" }}
					align={{ base: "stretch", sm: "flex-start" }}
				>
					<Heading
						lineClamp={2}
						flex="1"
						minW={0}
						overflowWrap="anywhere"
						size={{ base: "md", md: "lg" }}
					>
						{workspace.name}
					</Heading>
					<HStack
						flexShrink={0}
						gap="2"
						align="center"
						justify={{ base: "start", sm: "flex-end" }}
					>
						{isActive && (
							<Badge variant="subtle" colorPalette="green" size="sm">
								<Check />
								{t.activeBadge}
							</Badge>
						)}
						<WorkspaceStatusBadges workspace={workspace} size="sm" />
						<HStack gap="1">
							<RenameWorkspaceDialog
								workspace={workspace}
								readOnly={readOnly}
							/>
							<DeleteWorkspaceDialog
								workspace={workspace}
								isOnlyWorkspace={isOnlyWorkspace}
								readOnly={readOnly}
							/>
						</HStack>
					</HStack>
				</Flex>
				<Separator />
			</Card.Header>
			<Card.Body color="fg" pt={"4"}>
				<VStack align="stretch" gap="4">
					<WorkspacePublicityRow workspace={workspace} readOnly={readOnly} />
					{readOnly && (
						<Text color="fg.muted" fontSize="sm">
							{t.ownerOnlyAttributesHint}
						</Text>
					)}
				</VStack>
				<HStack w={"full"} mt={"4"} pt={"4"}>
					<WorkspaceCountRow
						label={t.table.boards}
						value={`${workspace.boardCount}`}
					/>
					<Separator orientation="vertical" height="4" size={"md"} />
					<WorkspaceCountRow label={t.table.items} value={itemCountValue} />
				</HStack>
			</Card.Body>
		</Card.Root>
	);
};

// ─── Workspace Manager ────────────────────────────────────────────────────────

export function WorkspaceManager({
	workspaces,
}: {
	workspaces: Array<Workspace>;
}) {
	const locale = useAtom(LocaleAtom)[0];
	const t = translations[locale].settings.workspace.manager;
	const ownedCount = workspaces.filter(
		(w) => w.access === "owner" || w.access == null,
	).length;
	const { session } = useAuth();
	// Unknown while the session loads, and the server checks it anyway.
	const canCreate = session?.canCreateWorkspaces !== false;

	return (
		<Box maxW={"full"} py="0">
			<Flex gap="2" my="2" placeContent={"space-between"} alignItems={"center"}>
				<Heading size={{ base: "sm", md: "md" }}>
					{t.heading}{" "}
					<Badge
						variant="subtle"
						colorPalette="gray"
						size={{ base: "xs", md: "sm" }}
						fontWeight="medium"
					>
						{ownedCount}
					</Badge>
				</Heading>
				<NewWorkspaceDialog canCreate={canCreate} />
			</Flex>
			{/* Not a tooltip: a disabled button opens none on touch or from the keyboard. */}
			{canCreate ? null : (
				<Text color="fg.muted" fontSize="sm" mb="3">
					{t.createNotAllowed}
				</Text>
			)}
			<SimpleGrid columns={[1, null, 1]} gap="3">
				{workspaces.map((w) => (
					<WorkspaceCard
						key={w.id}
						workspace={w}
						isOnlyWorkspace={ownedCount === 1}
					/>
				))}
			</SimpleGrid>
		</Box>
	);
}
