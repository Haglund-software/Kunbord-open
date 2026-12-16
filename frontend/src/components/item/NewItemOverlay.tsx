import {
	Box,
	Button,
	Checkbox,
	CloseButton,
	createOverlay,
	Dialog,
	HStack,
	Icon,
	IconButton,
	Kbd,
	Portal,
	Skeleton,
	SkeletonText,
	Span,
	Text,
	VStack,
} from "@chakra-ui/react";
import { Flex } from "@chakra-ui/react/flex";
import { Separator } from "@chakra-ui/react/separator";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { Check, RefreshCw, Undo2, WandSparkles, X } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { DraftItemsPanel } from "@/components/item/DraftItemsPanel";
import {
	ItemPropertyRows,
	NewItemDestinationRow,
} from "@/components/item/ItemPropertyRows";
import { ItemTextFields } from "@/components/item/ItemTextFields";
import { ITEM_NAME_MAX_CHARS } from "@/components/item/itemFieldLimits";
import { useItemAiErrorToast } from "@/components/item/useItemAiErrorToast";
import { HotkeyLine, useModKeyLabel } from "@/components/ui/common/HotkeyLine";
import { ToggleTip } from "@/components/ui/common/toggle-tip";
import type { IItem } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import type { NewItemDestination } from "@/lib/newItemDestinations";
import { resolveDefaultDestination } from "@/lib/newItemDestinations";
import type { Category } from "@/lib/types/category.ts";
import { Priorities } from "@/lib/types/item.ts";
import { DEFAULT_WORKSPACE_PREFERENCES } from "@/lib/types/workspaceSettings.ts";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import {
	generateDescriptionsMutation,
	generateNamesMutation,
	workspaceSettingsQuery,
} from "@/queries";
import { useAiAllowance } from "@/utils/hooks/useAiAllowance";
import { useSharedWorkspaceCollaborators } from "@/utils/hooks/useSharedWorkspaceCollaborators";
import { LocaleAtom } from "@/utils/jotai/Locale";

function AiGenerateIconButton({
	onClick,
	ariaLabel,
	loading,
	hint,
}: {
	onClick: () => void;
	ariaLabel: string;
	loading?: boolean;
	hint?: string;
}) {
	const button = (
		<IconButton
			aria-label={ariaLabel}
			variant="plain"
			size="md"
			onClick={onClick}
			loading={loading}
		>
			<Icon>
				<WandSparkles />
			</Icon>
		</IconButton>
	);

	if (!hint) return button;

	return (
		<ToggleTip content={hint} showArrow>
			<Box as="span" display="inline-flex">
				{button}
			</Box>
		</ToggleTip>
	);
}

/** Placeholder chip widths while names load, so the row keeps its shape. */
const SKELETON_CHIP_WIDTHS = ["28", "36", "32"];

/**
 * Name suggestions as chips: the user's own text first (so picking a
 * suggestion can be undone), then the suggestions, then "More". The chip
 * matching the current name is shown as selected.
 */
function NameSuggestions({
	t,
	original,
	suggestions,
	current,
	loading,
	aiPaused,
	onSelect,
	onMore,
}: {
	t: IItem["new"];
	original: string;
	suggestions: Array<string>;
	current: string;
	loading: boolean;
	/** No AI tokens left here, so "More" can't ask for more. */
	aiPaused: boolean;
	onSelect: (value: string) => void;
	onMore: () => void;
}) {
	if (!loading && suggestions.length === 0) return null;

	return (
		<Box pt="1">
			<Text fontSize="xs" color="fg.muted" mb="1">
				{t.nameSuggestionsLabel}
			</Text>
			<Flex wrap="wrap" gap="1" aria-busy={loading}>
				{original && (
					<Button
						size="xs"
						maxW="full"
						variant={current === original ? "subtle" : "ghost"}
						aria-pressed={current === original}
						aria-label={`${t.originalNameLabel}: ${original}`}
						onClick={() => onSelect(original)}
					>
						<Undo2 />
						<Span truncate>{original}</Span>
					</Button>
				)}
				{loading
					? SKELETON_CHIP_WIDTHS.map((w) => (
							<Skeleton key={w} h="8" w={w} rounded="l2" />
						))
					: suggestions.map((s) => (
							<Button
								key={s}
								size="xs"
								maxW="full"
								variant={current === s ? "subtle" : "outline"}
								aria-pressed={current === s}
								onClick={() => onSelect(s)}
							>
								<Span truncate>{s}</Span>
							</Button>
						))}
				{suggestions.length > 0 && (
					<Button
						size="xs"
						variant="ghost"
						onClick={onMore}
						disabled={loading || aiPaused}
					>
						<RefreshCw />
						{t.moreSuggestionsBtn}
					</Button>
				)}
			</Flex>
		</Box>
	);
}

/**
 * Below the description field: a suggestion waiting for Use/Discard when the
 * field already had the user's own text, or Try another/Undo once a
 * suggestion has been written into the field. While generating, each keeps
 * its place with its buttons disabled; a suggestion bound for the field
 * shows its placeholder in the field itself (see ItemTextFields).
 */
function DescriptionSuggestion({
	t,
	pending,
	preview,
	showUndo,
	aiPaused,
	onUse,
	onTryAnother,
	onDiscard,
	onUndo,
}: {
	t: IItem["new"];
	/** Where the suggestion being generated will go, or null when idle. */
	pending: "preview" | "field" | null;
	preview: string | null;
	showUndo: boolean;
	/** No AI tokens left here, so "Try another" can't ask again. */
	aiPaused: boolean;
	onUse: () => void;
	onTryAnother: () => void;
	onDiscard: () => void;
	onUndo: () => void;
}) {
	const busy = pending != null;

	if (pending === "preview" || preview != null) {
		return (
			<Box
				borderWidth="1px"
				borderColor="border.emphasized"
				bg="bg.subtle"
				rounded="l2"
				p="3"
				mt="1"
				aria-busy={busy}
			>
				<Text fontSize="xs" color="fg.muted" mb="1">
					{t.descriptionSuggestionLabel}
				</Text>
				{pending === "preview" ? (
					<SkeletonText noOfLines={3} gap="2" />
				) : (
					<Text fontSize="sm" whiteSpace="pre-wrap" wordBreak="break-word">
						{preview}
					</Text>
				)}
				<HStack mt="2" gap="1" wrap="wrap">
					<Button size="xs" onClick={onUse} disabled={busy}>
						<Check />
						{t.useSuggestionBtn}
					</Button>
					<Button
						size="xs"
						variant="ghost"
						onClick={onTryAnother}
						disabled={busy || aiPaused}
					>
						<RefreshCw />
						{t.tryAnotherBtn}
					</Button>
					<Button size="xs" variant="ghost" onClick={onDiscard} disabled={busy}>
						<X />
						{t.discardSuggestionBtn}
					</Button>
				</HStack>
			</Box>
		);
	}

	if (!showUndo) return null;

	return (
		<HStack gap="1" pt="1" wrap="wrap">
			<Icon color="fg.muted" boxSize="3.5">
				<WandSparkles />
			</Icon>
			<Text fontSize="xs" color="fg.muted" me="auto">
				{t.descriptionGeneratedLabel}
			</Text>
			<Button size="xs" variant="ghost" onClick={onTryAnother} disabled={busy}>
				<RefreshCw />
				{t.tryAnotherBtn}
			</Button>
			<Button size="xs" variant="ghost" onClick={onUndo} disabled={busy}>
				<Undo2 />
				{t.undoSuggestionBtn}
			</Button>
		</HStack>
	);
}

export interface NewItemValues {
	name: string;
	description: string;
	categoryId: string | null;
	priority: Priorities;
	assigneeUserId: string | null;
}

interface NewItemOverlayDialogProps {
	destinations: Array<NewItemDestination>;
	/** Destination pre-selected each time the dialog opens. */
	defaultDestination: string | null;
	onCreate: (destination: string, values: NewItemValues) => void;
	/** Saves an accepted AI draft on a board; resolves false when it was not saved. */
	onAddDraft: (
		boardId: string,
		values: NewItemValues,
		silent: boolean,
	) => Promise<boolean>;
	setIsMultiCreate: Dispatch<SetStateAction<boolean>>;
	isMultiCreate: boolean;
	onDialogClose?: () => void;
	selectedCategoryId: string | null;
	categories: Array<Category>;
}

const dialogId = "custom-add-item-dialog";

export type NewItemDialogProps = Omit<
	NewItemOverlayDialogProps,
	"onDialogClose"
>;

export function closeNewItemOverlay() {
	if (dialog.has(dialogId)) void dialog.close(dialogId);
}

export function openNewItemOverlay(props: NewItemOverlayDialogProps) {
	return dialog.open(dialogId, props);
}

export function updateNewItemOverlay(props: NewItemOverlayDialogProps) {
	if (dialog.has(dialogId)) dialog.update(dialogId, props);
}

/** Matches the backend's MaxLength on AI prompts; longer prompts are rejected. */
const PROMPT_MAX_CHARS = 50;

/** Matches the backend's `MaxExcludedSuggestions`; more are rejected. */
const MAX_EXCLUDED_SUGGESTIONS = 9;

const dialog = createOverlay<NewItemOverlayDialogProps>((props) => {
	const {
		destinations,
		defaultDestination,
		onCreate,
		onAddDraft,
		setIsMultiCreate,
		isMultiCreate,
		selectedCategoryId,
		onDialogClose,
		categories,
		...overlayProps
	} = props;

	const [name, setName] = useState("");
	const locale = useAtomValue(LocaleAtom);
	const itemTranslations = translations[locale].item;
	const t = itemTranslations.new;
	const { isSignedIn } = useAuth();
	const {
		isShared,
		collaborators,
		isPending: collaboratorsPending,
	} = useSharedWorkspaceCollaborators();
	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const { data: settings } = useQuery(
		workspaceSettingsQuery(selectedWorkspaceId, isSignedIn === true),
	);
	const aiTextSuggestionsEnabled =
		settings?.preferences.isAiTextSuggestionsEnabled ??
		DEFAULT_WORKSPACE_PREFERENCES.isAiTextSuggestionsEnabled;
	const handleAiError = useItemAiErrorToast(t.toasts.tryAgain);
	// Out of tokens here: the AI buttons explain why instead of asking.
	const { paused: aiPaused, pausedMessage: aiPausedMessage } = useAiAllowance(
		selectedWorkspaceId,
		aiTextSuggestionsEnabled,
	);

	const [priority, setPriority] = useState<Priorities>(Priorities.None);
	const [description, setDescription] = useState("");
	const [categoryId, setCategoryId] = useState<string | null>(
		selectedCategoryId,
	);
	const [assigneeUserId, setAssigneeUserId] = useState<string | null>(null);
	const [pickedDestination, setPickedDestination] = useState<string | null>(
		defaultDestination,
	);
	/** Showing the AI draft panel instead of the single-item fields. */
	const [draftMode, setDraftMode] = useState(false);
	const [nameSuggestions, setNameSuggestions] = useState<Array<string>>([]);
	/** Names shown for `lastAiPrompt` so far, sent back so "More" gives new ones. */
	const [seenNames, setSeenNames] = useState<Array<string>>([]);
	const [lastAiPrompt, setLastAiPrompt] = useState("");
	/** A suggestion waiting for Use/Discard, because the field held the user's own text. */
	const [descriptionPreview, setDescriptionPreview] = useState<string | null>(
		null,
	);
	/** The suggestion last written into the field, and the user's text it replaced. */
	const [appliedDescription, setAppliedDescription] = useState<{
		text: string;
		replaced: string;
	} | null>(null);
	/** Descriptions shown for `cardTitle` so far, sent back so "Try another" gives a new one. */
	const [seenDescriptions, setSeenDescriptions] = useState<{
		cardTitle: string;
		texts: Array<string>;
	}>({ cardTitle: "", texts: [] });
	const nameInputRef = useRef<HTMLInputElement>(null);
	const modKey = useModKeyLabel();

	const descriptionIsSuggestion =
		appliedDescription != null && description === appliedDescription.text;
	const hasOwnDescription =
		description.trim() !== "" && !descriptionIsSuggestion;

	const applyDescription = (text: string) => {
		// Undo goes back to the user's own text, however many suggestions were tried since.
		setAppliedDescription({
			text,
			replaced: descriptionIsSuggestion
				? appliedDescription.replaced
				: description,
		});
		setDescription(text);
		setDescriptionPreview(null);
	};

	const namesMutation = useMutation({
		...generateNamesMutation(selectedWorkspaceId ?? null),
		onSuccess: (names, { prompt, exclude }) => {
			setLastAiPrompt(prompt);
			setNameSuggestions(names);
			setSeenNames([...exclude, ...names].slice(-MAX_EXCLUDED_SUGGESTIONS));
		},
		onError: (error) => handleAiError(error, t.toasts.generateNamesFailed),
	});

	const descriptionsMutation = useMutation({
		...generateDescriptionsMutation(selectedWorkspaceId ?? null),
		onSuccess: (descriptions, { cardTitle, exclude }) => {
			const suggestion = descriptions.at(0);
			if (suggestion === undefined) return;
			setSeenDescriptions({
				cardTitle,
				texts: [...exclude, suggestion].slice(-MAX_EXCLUDED_SUGGESTIONS),
			});
			// Never overwrite what the user wrote themselves without asking.
			if (hasOwnDescription) setDescriptionPreview(suggestion);
			else applyDescription(suggestion);
		},
		onError: (error) =>
			handleAiError(error, t.toasts.generateDescriptionsFailed),
	});

	const resetAiState = () => {
		setNameSuggestions([]);
		setSeenNames([]);
		setLastAiPrompt("");
		setDescriptionPreview(null);
		setAppliedDescription(null);
		setSeenDescriptions({ cardTitle: "", texts: [] });
	};

	const resetFields = () => {
		setName("");
		setDescription("");
		resetAiState();
	};

	const resetProperties = () => {
		setCategoryId(selectedCategoryId);
		setPriority(Priorities.None);
		setAssigneeUserId(null);
		setPickedDestination(defaultDestination);
	};

	const isOpen = overlayProps.open === true;

	const resetOnOpen = useEffectEvent(() => {
		resetProperties();
		resetAiState();
		setDraftMode(false);
	});
	useEffect(() => {
		if (isOpen) resetOnOpen();
	}, [isOpen]);

	const resetOnWorkspaceChange = useEffectEvent(() => {
		resetProperties();
		resetFields();
	});
	// biome-ignore lint/correctness/useExhaustiveDependencies: start from empty fields whenever the workspace changes.
	useEffect(() => {
		resetOnWorkspaceChange();
	}, [selectedWorkspaceId]);

	// An Effect Event: resetAiState is a new function each render, so listing
	// it would re-run this effect, and set state, on every render.
	const clearAiSuggestions = useEffectEvent(resetAiState);
	useEffect(() => {
		if (!aiTextSuggestionsEnabled) clearAiSuggestions();
	}, [aiTextSuggestionsEnabled]);

	const handleMoreNames = () => {
		if (aiPaused) return;
		namesMutation.mutate({ prompt: lastAiPrompt, exclude: seenNames });
	};

	const handleGenerateNames = () => {
		if (aiPaused) return;
		// An empty name shows the hint on the button instead.
		const prompt = name.trim().slice(0, PROMPT_MAX_CHARS);
		if (!prompt) return;
		// Still on the last prompt or one of its suggestions: same as "More",
		// rather than making a suggestion the new prompt.
		if (prompt === lastAiPrompt || nameSuggestions.includes(name)) {
			handleMoreNames();
			return;
		}
		namesMutation.mutate({ prompt, exclude: [] });
	};

	const handleGenerateDescriptions = () => {
		if (aiPaused) return;
		const cardTitle = name.trim().slice(0, ITEM_NAME_MAX_CHARS);
		if (!cardTitle) return;
		const prompt = (lastAiPrompt || cardTitle).slice(0, PROMPT_MAX_CHARS);
		const exclude =
			seenDescriptions.cardTitle === cardTitle ? seenDescriptions.texts : [];
		descriptionsMutation.mutate({ prompt, cardTitle, exclude });
	};

	const handleUndoDescription = () => {
		if (appliedDescription == null) return;
		setDescription(appliedDescription.replaced);
		setAppliedDescription(null);
	};

	// Where the pending suggestion will land, by the same rule as onSuccess.
	const descriptionPending = descriptionsMutation.isPending
		? hasOwnDescription
			? "preview"
			: "field"
		: null;

	const nameTrimmed = name.trim();

	// A board that vanished while the dialog was open is not a valid pick.
	const destination = destinations.some((d) => d.value === pickedDestination)
		? pickedDestination
		: resolveDefaultDestination(destinations);
	const selectedDestination = destinations.find((d) => d.value === destination);

	// Drafts are for a board: not offered for the archive or with AI off.
	const canDraft =
		aiTextSuggestionsEnabled &&
		destination != null &&
		selectedDestination?.isArchive === false;
	const drafting = canDraft && draftMode;

	const handleCreate = () => {
		// The single-item fields are hidden while drafting; the hotkey must not save them.
		if (drafting) return;
		const trimmed = name.trim();
		if (!trimmed) return;

		const categoryAllowed =
			categoryId != null && categories.some((c) => c.id === categoryId);
		const assigneeAllowed =
			isShared &&
			assigneeUserId != null &&
			collaborators.some((c) => c.userId === assigneeUserId);

		if (destination == null) return;
		onCreate(destination, {
			name: trimmed,
			description: description.trim(),
			categoryId: categoryAllowed ? categoryId : null,
			priority,
			assigneeUserId: assigneeAllowed ? assigneeUserId : null,
		});
		resetFields();

		if (isMultiCreate) {
			requestAnimationFrame(() => nameInputRef.current?.focus());
		} else {
			props.onOpenChange?.({ open: false });
		}
	};

	useHotkey(
		"Mod+Enter",
		() => {
			handleCreate();
		},
		{
			enabled: isOpen,
			conflictBehavior: "allow",
		},
	);
	useHotkey(
		"Mod+Shift+M",
		() => {
			setIsMultiCreate((p) => !p);
		},
		{
			enabled: isOpen,
			conflictBehavior: "replace",
		},
	);
	return (
		<Dialog.Root
			unmountOnExit={true}
			id={dialogId}
			{...overlayProps}
			closeOnInteractOutside={!isMultiCreate && !drafting}
			role="dialog"
			lazyMount={true}
			size={{ mdDown: "full", md: "lg" }}
			onExitComplete={() => {
				resetFields();
				setIsMultiCreate(false);
				onDialogClose?.();
			}}
		>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content>
						<Dialog.Header>
							<Dialog.Title>
								{drafting
									? t.dialogTitleDraft
									: isMultiCreate
										? t.dialogTitleMulti
										: t.dialogTitleSingle}
							</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body
							minW={0}
							px={{ base: 3, mdDown: 2 }}
							pb={{ base: 2, mdDown: 0 }}
							display="grid"
							gap={{ base: 4, mdDown: 1 }}
						>
							<NewItemDestinationRow
								idPrefix="new-item"
								options={destinations}
								value={destination ?? ""}
								onChange={setPickedDestination}
							/>
							<Text fontWeight="semibold">
								{selectedDestination?.isArchive ? (
									t.placementArchive
								) : (
									<>
										{t.placementPrefix}{" "}
										<Text
											rounded="md"
											p="1"
											bg={
												selectedDestination?.hex
													? `${selectedDestination.hex}/30`
													: undefined
											}
											as="span"
										>
											{selectedDestination?.label}
										</Text>{" "}
										{t.placementSuffix}
									</>
								)}
							</Text>
							{canDraft && (
								<Button
									size="sm"
									variant="outline"
									justifySelf="start"
									onClick={() => setDraftMode((on) => !on)}
								>
									<WandSparkles />
									{drafting ? t.writeOneItemBtn : t.draftSeveralBtn}
								</Button>
							)}
							{drafting && destination != null ? (
								<DraftItemsPanel
									key={destination}
									t={t}
									boardId={destination}
									categories={categories}
									onAccept={(values, silent) =>
										onAddDraft(destination, values, silent)
									}
								/>
							) : (
								<>
									<ItemTextFields
										name={name}
										onNameChange={setName}
										description={description}
										onDescriptionChange={setDescription}
										nameLabel={t.nameLabel}
										namePlaceholder={t.namePlaceholder}
										descriptionLabel={t.descLabel}
										descriptionPlaceholder={t.descPlaceholder}
										descriptionRows={4}
										autoFocusName
										nameInputRef={nameInputRef}
										nameEndElement={
											aiTextSuggestionsEnabled ? (
												<AiGenerateIconButton
													ariaLabel={t.generateNameAria}
													onClick={handleGenerateNames}
													loading={namesMutation.isPending}
													hint={
														aiPausedMessage ??
														(!nameTrimmed ? t.generateNamesEmpty : undefined)
													}
												/>
											) : undefined
										}
										nameFooter={
											<NameSuggestions
												t={t}
												original={lastAiPrompt}
												suggestions={nameSuggestions}
												current={name}
												loading={namesMutation.isPending}
												aiPaused={aiPaused}
												onSelect={setName}
												onMore={handleMoreNames}
											/>
										}
										descriptionAction={
											aiTextSuggestionsEnabled ? (
												<AiGenerateIconButton
													ariaLabel={t.generateDescriptionAria}
													onClick={handleGenerateDescriptions}
													loading={descriptionsMutation.isPending}
													hint={
														aiPausedMessage ??
														(!nameTrimmed ? t.descriptionNeedsName : undefined)
													}
												/>
											) : undefined
										}
										descriptionLoading={descriptionPending === "field"}
										descriptionFooter={
											<DescriptionSuggestion
												t={t}
												pending={descriptionPending}
												preview={descriptionPreview}
												showUndo={descriptionIsSuggestion}
												aiPaused={aiPaused}
												onUse={() => {
													if (descriptionPreview != null)
														applyDescription(descriptionPreview);
												}}
												onTryAnother={handleGenerateDescriptions}
												onDiscard={() => setDescriptionPreview(null)}
												onUndo={handleUndoDescription}
											/>
										}
									/>

									<Separator />

									<ItemPropertyRows
										idPrefix="new-item"
										isSignedIn={isSignedIn === true}
										priority={priority}
										onPriorityChange={setPriority}
										categories={categories}
										categoryId={categoryId}
										onCategoryChange={setCategoryId}
										showAssignee={isShared}
										collaborators={collaborators}
										collaboratorsPending={collaboratorsPending}
										assigneeUserId={assigneeUserId}
										onAssigneeChange={setAssigneeUserId}
									/>

									<Separator />
									<Checkbox.Root
										checked={isMultiCreate}
										onCheckedChange={(e) => setIsMultiCreate(!!e.checked)}
										variant="outline"
									>
										<Checkbox.HiddenInput />
										<Checkbox.Control />
										<Checkbox.Label>{t.keepOpenLabel}</Checkbox.Label>
									</Checkbox.Root>
								</>
							)}
						</Dialog.Body>
						<Dialog.Footer gap={{ base: 3, smDown: 1 }} alignItems="center">
							<VStack
								align="start"
								gap="2"
								me="auto"
								hideBelow={"sm"}
								visibility={drafting ? "hidden" : undefined}
							>
								<HotkeyLine
									label={t.shortcutCreate}
									keys={
										<>
											<Kbd>{modKey}</Kbd>+<Kbd>Enter</Kbd>
										</>
									}
								/>
								<HotkeyLine
									label={t.shortcutToggleMulti}
									keys={
										<>
											<Kbd>{modKey}</Kbd>+<Kbd>Shift</Kbd>+<Kbd>M</Kbd>
										</>
									}
								/>
								<HotkeyLine label={t.shortcutCancel} keys={<Kbd>Esc</Kbd>} />
							</VStack>
							<Dialog.ActionTrigger asChild>
								<Button variant="outline">
									{drafting ? t.doneBtn : t.cancelBtn}
								</Button>
							</Dialog.ActionTrigger>
							{!drafting && (
								<Button
									onClick={handleCreate}
									disabled={name.trim() === "" || destination == null}
								>
									{isMultiCreate ? t.createNextBtn : t.createBtn}
								</Button>
							)}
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

export function NewItemOverlayViewport() {
	return <dialog.Viewport />;
}
