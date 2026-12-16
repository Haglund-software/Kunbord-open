import {
	Badge,
	Box,
	Button,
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
	Span,
	Text,
	VStack,
} from "@chakra-ui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { isHTTPError } from "ky";
import { Pencil, Tag, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createCategory, deleteCategory, updateCategory } from "@/api";
import { GenerateCategoriesPrompt } from "@/components/settings/GenerateCategoriesPrompt";
import { GeneratedCategorySuggestions } from "@/components/settings/GeneratedCategorySuggestions";
import { DefaultError } from "@/components/ui/common/DefaultError.tsx";
import {
	HotkeyLine,
	useDialogModEnter,
	useModKeyLabel,
} from "@/components/ui/common/HotkeyLine";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader.tsx";
import { toaster } from "@/components/ui/common/toaster";
import { Tooltip } from "@/components/ui/common/tooltip";
import { CategoryTagColorPicker } from "@/components/ui/settings/CategoryTagColorPicker";
import { STATIC_BOARD_COLORS } from "@/data/staticColors.ts";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import type { BoardColor } from "@/lib/types/board";
import type { Category, SuggestedCategory } from "@/lib/types/category";
import { DEFAULT_USER_PREFERENCES } from "@/lib/types/userPreferences";
import type { WorkspaceSettings } from "@/lib/types/workspaceSettings";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { categoriesQuery, queryKeys, userPreferencesQuery } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

const NAME_MAX_CHARS = 50;
const CATEGORY_SEARCH_THRESHOLD = 6;
const TALL_CATEGORY_NAME_LENGTH = 30;

function errorToast(title: string, description?: string) {
	toaster.create({ title, description, type: "error", closable: true });
}

function successToast(title: string, description?: string) {
	toaster.create({ title, description, type: "success", closable: true });
}

// ─── New Category Dialog ───────────────────────────────────────────────────────

function NewCategoryDialog({
	colorsArray,
	readOnly = false,
}: {
	colorsArray: Array<BoardColor>;
	readOnly?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [selectedColor, setSelectedColor] = useState("");
	const queryClient = useQueryClient();
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.categories.manager;
	const modKey = useModKeyLabel();

	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;

	const mutation = useMutation({
		mutationKey: ["PostNewCategory", selectedWorkspaceId, name] as const,
		mutationFn: async (args: { name: string; colorTagId: string | null }) => {
			if (!selectedWorkspaceId) throw new Error("No workspace selected");
			return createCategory(args.name, args.colorTagId, selectedWorkspaceId);
		},
		onSuccess: (result) => {
			queryClient.setQueryData(
				queryKeys.categories(selectedWorkspaceId),
				(prev: Array<Category> = []) => [...prev, result],
			);
			successToast(t.toasts.created, result.name);
			setOpen(false);
			setName("");
			setSelectedColor("");
		},
		onError: (error) => {
			if (isHTTPError(error) && error.response.status === 409) {
				errorToast(t.toasts.alreadyExists);
				return;
			}
			errorToast(t.toasts.createFailed, t.toasts.tryAgain);
		},
	});

	function handleSubmit() {
		const trimmed = name.trim();
		if (!trimmed) return;
		mutation.mutate({ name: trimmed, colorTagId: selectedColor || null });
	}

	useDialogModEnter(handleSubmit, { enabled: open, role: "create" });

	if (readOnly) return null;

	return (
		<Dialog.Root
			open={open}
			onOpenChange={(e) => {
				setOpen(e.open);
				if (!e.open) {
					setName("");
					setSelectedColor("");
				}
			}}
			lazyMount
		>
			<Dialog.Trigger asChild>
				<Button size="sm" variant="outline">
					<Tag />
					{t.newCategory}
				</Button>
			</Dialog.Trigger>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content>
						<Dialog.Header>
							<Dialog.Title>{t.newCategoryTitle}</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body display="grid" gap="5">
							<Field.Root>
								<Field.Label>{t.nameLabel}</Field.Label>
								<Input
									placeholder={t.namePlaceholder}
									value={name}
									maxLength={NAME_MAX_CHARS}
									autoFocus
									onChange={(e) =>
										setName(e.currentTarget.value.slice(0, NAME_MAX_CHARS))
									}
								/>
								<Field.HelperText>
									<Span color="fg.muted" textStyle="xs">
										{name.length} / {NAME_MAX_CHARS}
									</Span>
								</Field.HelperText>
							</Field.Root>
							<Separator />
							<CategoryTagColorPicker
								colorsArray={colorsArray}
								selectedColor={selectedColor}
								onSelectColor={setSelectedColor}
								tagColorLabel={t.tagColor}
								noColorLabel={t.noColor}
								activeColorLabel={t.activeColor}
							/>
						</Dialog.Body>
						<Dialog.Footer gap="3" alignItems="center">
							<VStack align="start" gap="1" me="auto">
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
								colorPalette="teal"
								loading={mutation.isPending}
								disabled={mutation.isPending || !name.trim()}
								onClick={handleSubmit}
							>
								<Tag />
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

// ─── Edit Category Dialog ──────────────────────────────────────────────────────

function EditCategoryDialog({
	category,
	colorsArray,
	readOnly = false,
}: {
	category: Category;
	colorsArray: Array<BoardColor>;
	readOnly?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState(category.name);
	const [selectedColor, setSelectedColor] = useState(category.colorTagId ?? "");
	const queryClient = useQueryClient();
	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.categories.manager;
	const modKey = useModKeyLabel();

	const mutation = useMutation({
		mutationFn: async (args: { name: string; colorTagId: string | null }) => {
			if (!selectedWorkspaceId) throw new Error("No workspace selected");
			return updateCategory(category.id, args, selectedWorkspaceId);
		},
		onSuccess: (result) => {
			queryClient.setQueryData(
				queryKeys.categories(selectedWorkspaceId),
				(prev: Array<Category> = []) =>
					prev.map((c) =>
						c.id === result.id
							? { ...c, name: result.name, colorTagId: result.colorTagId }
							: c,
					),
			);
			successToast(t.toasts.updated, result.name);
			setOpen(false);
		},
		onError: () => {
			errorToast(t.toasts.updateFailed, t.toasts.tryAgain);
		},
	});

	const hasChanges =
		name.trim() !== category.name ||
		selectedColor !== (category.colorTagId ?? "");

	function handleSubmit() {
		const trimmed = name.trim();
		if (!trimmed || !hasChanges) return;
		mutation.mutate({ name: trimmed, colorTagId: selectedColor || null });
	}

	useDialogModEnter(handleSubmit, { enabled: open, role: "row" });

	if (readOnly) return null;

	return (
		<Dialog.Root
			open={open}
			onOpenChange={(e) => {
				setOpen(e.open);
				if (!e.open) {
					setName(category.name);
					setSelectedColor(category.colorTagId ?? "");
				}
			}}
			lazyMount
		>
			<Tooltip content={t.editAriaLabel}>
				<Dialog.Trigger asChild>
					<IconButton
						size={{ mdDown: "sm", md: "md", xl: "lg" }}
						variant="ghost"
						colorPalette="teal"
						aria-label={t.editAriaLabel}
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
							<Dialog.Title>{t.editCategoryTitle}</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body display="grid" gap="5">
							<Field.Root>
								<Field.Label>{t.nameLabel}</Field.Label>
								<Input
									value={name}
									maxLength={NAME_MAX_CHARS}
									autoFocus
									onChange={(e) =>
										setName(e.currentTarget.value.slice(0, NAME_MAX_CHARS))
									}
								/>
								<Field.HelperText>
									<Span color="fg.muted" textStyle="xs">
										{name.length} / {NAME_MAX_CHARS}
									</Span>
								</Field.HelperText>
							</Field.Root>
							<Separator />
							<CategoryTagColorPicker
								colorsArray={colorsArray}
								selectedColor={selectedColor}
								onSelectColor={setSelectedColor}
								tagColorLabel={t.tagColor}
								noColorLabel={t.noColor}
								activeColorLabel={t.activeColor}
							/>
						</Dialog.Body>
						<Dialog.Footer gap="3" alignItems="center">
							<VStack align="start" gap="1" me="auto">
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
								colorPalette="teal"
								loading={mutation.isPending}
								disabled={mutation.isPending || !name.trim() || !hasChanges}
								onClick={handleSubmit}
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

// ─── Delete Category Dialog ────────────────────────────────────────────────────

function DeleteCategoryDialog({
	category,
	readOnly = false,
}: {
	category: Category;
	readOnly?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const queryClient = useQueryClient();
	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.categories.manager;

	const mutation = useMutation({
		mutationFn: async () => {
			if (!selectedWorkspaceId) throw new Error("No workspace selected");
			return deleteCategory(category.id, selectedWorkspaceId);
		},
		onSuccess: () => {
			queryClient.setQueryData(
				queryKeys.categories(selectedWorkspaceId),
				(prev: Array<Category> = []) =>
					prev.filter((c) => c.id !== category.id),
			);
			successToast(t.toasts.deleted);
			setOpen(false);
		},
		onError: () => {
			errorToast(t.toasts.deleteFailed, t.toasts.tryAgain);
		},
	});

	if (readOnly) return null;

	return (
		<Dialog.Root open={open} onOpenChange={(e) => setOpen(e.open)} lazyMount>
			<Dialog.Trigger asChild>
				<IconButton
					size="xs"
					variant="ghost"
					aria-label={t.deleteAriaLabel}
					color="fg.muted"
					_hover={{ color: "red.500" }}
				>
					<Trash2 />
				</IconButton>
			</Dialog.Trigger>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content>
						<Dialog.Header>
							<VStack align="start" gap="1" w="full">
								<Dialog.Title lineHeight="snug" textWrap="pretty" w="full">
									{t.deleteCategoryTitle.replace("{{name}}", category.name)}
								</Dialog.Title>
								<Dialog.Description
									color="fg.muted"
									textWrap="pretty"
									lineHeight="tall"
									w="full"
								>
									{t.deleteCategoryDescription}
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
									<Box fontWeight="semibold">{t.deleteWarningTitle}</Box>
									<Box color="fg.muted" textWrap="pretty">
										{t.deleteWarningBody}
									</Box>
								</Box>
							</Box>
						</Dialog.Body>
						<Dialog.Footer gap="3">
							<Dialog.ActionTrigger asChild>
								<Button variant="outline">{t.cancelBtn}</Button>
							</Dialog.ActionTrigger>
							<Button
								colorPalette="red"
								loading={mutation.isPending}
								disabled={mutation.isPending}
								onClick={() => mutation.mutate()}
							>
								<Trash2 />
								{t.deleteBtn}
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

// ─── Category Row ──────────────────────────────────────────────────────────────

function CategoryRow({
	category,
	colorsArray,
	showItemCount,
	readOnly = false,
}: {
	category: Category;
	colorsArray: Array<BoardColor>;
	showItemCount: boolean;
	readOnly?: boolean;
}) {
	const itemCount = category.itemCount ?? 0;
	const canDelete = itemCount === 0;
	const colorHex = colorsArray.find(
		(c) => c.id === category.colorTagId,
	)?.hexCode;
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.categories.manager;
	const isTallName = category.name.length > TALL_CATEGORY_NAME_LENGTH;

	return (
		<HStack
			px="3"
			py="2.5"
			borderWidth="1px"
			borderColor="border.subtle"
			rounded="md"
			gap="3"
			align="center"
		>
			<Box
				px="2.5"
				py={isTallName ? "2" : "0.5"}
				minH={isTallName ? "14" : "10"}
				rounded="md"
				bg={colorHex ? `${colorHex}18` : "bg.subtle"}
				borderWidth="1px"
				borderColor={colorHex ? `${colorHex}40` : "border"}
				flex="1"
				minW="0"
				display="flex"
				alignItems="center"
				gap="1.5"
			>
				<Box
					w="8px"
					h="8px"
					rounded="full"
					bg={colorHex ?? "fg.muted"}
					flexShrink={0}
				/>
				<Text
					flex="1"
					minW="0"
					fontSize="sm"
					fontWeight="medium"
					color="fg"
					lineClamp={2}
					lineHeight="short"
					overflowWrap="anywhere"
					textAlign="left"
					whiteSpace="normal"
				>
					{category.name}
				</Text>
			</Box>
			{showItemCount && (
				<Text
					fontSize="xs"
					color="fg.muted"
					textAlign={"center"}
					flexShrink={0}
					minW={"20"}
					whiteSpace={"nowrap"}
				>
					{t.itemCount(itemCount)}
				</Text>
			)}
			<HStack gap="1" ms="auto">
				<EditCategoryDialog
					category={category}
					colorsArray={colorsArray}
					readOnly={readOnly}
				/>
				{canDelete ? (
					<DeleteCategoryDialog category={category} readOnly={readOnly} />
				) : (
					<Tooltip content={t.cantDeleteTooltip} showArrow>
						<Box as="span" display="inline-flex">
							<IconButton
								size="xs"
								variant="ghost"
								aria-label={t.cantDeleteAriaLabel}
								color="fg.subtle"
								disabled
							>
								<Trash2 />
							</IconButton>
						</Box>
					</Tooltip>
				)}
			</HStack>
		</HStack>
	);
}

// ─── Category Manager ──────────────────────────────────────────────────────────

export function CategoryManager({
	settings,
	readOnly = false,
}: {
	settings: WorkspaceSettings;
	readOnly?: boolean;
}) {
	const { userId } = useAuth();
	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.categories.manager;
	const boardColors = STATIC_BOARD_COLORS;

	const { data: userPreferences } = useQuery(
		userPreferencesQuery(userId, true),
	);
	const showItemCount =
		userPreferences?.showItemCount ?? DEFAULT_USER_PREFERENCES.showItemCount;
	const aiTextSuggestionsEnabled =
		settings.preferences.isAiTextSuggestionsEnabled;

	const {
		data: categories = [],
		isPending,
		isError,
	} = useQuery(categoriesQuery(selectedWorkspaceId ?? null, true));

	const [searchQuery, setSearchQuery] = useState("");
	const [suggestedCategories, setSuggestedCategories] = useState<
		Array<SuggestedCategory>
	>([]);

	// A new workspace starts with an empty search and no suggestions. Reset
	// while rendering, so the previous workspace's query never paints.
	const [listWorkspaceId, setListWorkspaceId] = useState(selectedWorkspaceId);
	if (listWorkspaceId !== selectedWorkspaceId) {
		setListWorkspaceId(selectedWorkspaceId);
		setSearchQuery("");
		setSuggestedCategories([]);
	}

	useEffect(() => {
		if (!aiTextSuggestionsEnabled) setSuggestedCategories([]);
	}, [aiTextSuggestionsEnabled]);

	const filteredCategories = useMemo(() => {
		const normalized = searchQuery.trim().toLocaleLowerCase(locale);
		if (!normalized) return categories;
		return categories.filter((category) =>
			category.name.toLocaleLowerCase(locale).includes(normalized),
		);
	}, [categories, locale, searchQuery]);

	const shouldShowSearch = categories.length >= CATEGORY_SEARCH_THRESHOLD;

	const count = categories.length;

	if (isPending) return <SimpleLoader text={t.loading} minH={"dvh"} />;

	if (isError) return <DefaultError showRetry={true} message={t.loadFailed} />;

	return (
		<Box
			w="full"
			py="8"
			gap="4"
			display="flex"
			flexDirection="row"
			flexWrap="wrap"
			alignItems="center"
		>
			{/* <HStack align="flex-end" mb="6"> */}
			<VStack w="full" align="start" gap="1" flex="1">
				<HStack gap="2" align="center">
					<Heading size="sm">{t.heading}</Heading>
					{showItemCount && (
						<Badge
							variant="subtle"
							colorPalette="gray"
							fontSize="xs"
							fontWeight="medium"
						>
							{count}
						</Badge>
					)}
				</HStack>
				<Text fontSize="sm" color="fg.muted">
					{t.description}
				</Text>
			</VStack>

			<HStack gap="2">
				{aiTextSuggestionsEnabled && !readOnly && (
					<GenerateCategoriesPrompt
						shownSuggestions={suggestedCategories.map((s) => s.name)}
						setSuggestedCategories={setSuggestedCategories}
					/>
				)}
				<NewCategoryDialog colorsArray={boardColors} readOnly={readOnly} />
			</HStack>
			{/* </HStack> */}

			{readOnly && (
				<Text color="fg.muted" fontSize="sm" w="full">
					{t.categoriesReadOnlyHint}
				</Text>
			)}

			{aiTextSuggestionsEnabled && !readOnly && (
				<GeneratedCategorySuggestions
					suggestions={suggestedCategories}
					colorsArray={boardColors}
					onAccepted={(clientId) =>
						setSuggestedCategories((prev) =>
							prev.filter((s) => s.clientId !== clientId),
						)
					}
					onDecline={(clientId) =>
						setSuggestedCategories((prev) =>
							prev.filter((s) => s.clientId !== clientId),
						)
					}
				/>
			)}

			{shouldShowSearch && count > 0 && (
				<Input
					aria-label={t.searchPlaceholder}
					mb="4"
					size="sm"
					w="full"
					placeholder={t.searchPlaceholder}
					value={searchQuery}
					onChange={(e) => setSearchQuery(e.target.value)}
				/>
			)}

			{count === 0 && (
				<Box
					w="full"
					borderWidth="1px"
					borderStyle="dashed"
					borderColor="border"
					rounded="md"
					px="4"
					py="6"
					textAlign="center"
				>
					<Text fontSize="sm" color="fg.muted">
						{t.emptyStatePrefix}{" "}
						<Text as="span" fontWeight="medium" color="fg">
							{t.emptyStateHighlight}
						</Text>{" "}
						{t.emptyStateSuffix}
					</Text>
				</Box>
			)}

			{count > 0 && (
				<VStack w="full" align="stretch" gap="2">
					{filteredCategories.length === 0 ? (
						<Text aria-live="polite" fontSize="sm" color="fg.muted">
							{t.noSearchResults}
						</Text>
					) : (
						filteredCategories.map((category) => (
							<CategoryRow
								key={category.id}
								category={category}
								colorsArray={boardColors}
								showItemCount={showItemCount}
								readOnly={readOnly}
							/>
						))
					)}
				</VStack>
			)}
		</Box>
	);
}
