import {
	Box,
	Button,
	Link as ChakraLink,
	createListCollection,
	Flex,
	HStack,
	Icon,
	Portal,
	Select,
	Text,
} from "@chakra-ui/react";
import { Link } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import type { LucideIcon } from "lucide-react";
import { Archive, Flag, Forward, Tag, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import {
	openSettingsMenu,
	prefetchSettingsMenu,
} from "@/components/settings/SettingsMenuOverlayViewport";
import { CollaboratorAvatar } from "@/components/ui/common/CollaboratorAvatar";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import { translations } from "@/i18n/translations";
import type { NewItemDestination } from "@/lib/newItemDestinations";
import {
	isPriority,
	PRIORITIES_HIGH_TO_LOW,
	PRIORITY_PRESENTATION,
} from "@/lib/priorityPresentation";
import type { Board } from "@/lib/types/board";
import type { Category } from "@/lib/types/category";
import type { Priorities } from "@/lib/types/item";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import { resolveWorkspaceAccessDisplayName } from "@/lib/userDisplay";
import { LocaleAtom } from "@/utils/jotai/Locale";

const NO_CATEGORY = "__none__";
const UNASSIGNED = "__unassigned__";
const KEEP_BOARD = "__keep__";

interface PropertySelectProps<T extends { label: string; value: string }> {
	id: string;
	ariaLabel: string;
	collection: ReturnType<typeof createListCollection<T>>;
	value: string;
	disabled?: boolean;
	placeholder?: string;
	renderItem: (item: T) => ReactNode;
	onChange: (value: string) => void;
}

function PropertySelect<T extends { label: string; value: string }>({
	id,
	ariaLabel,
	collection,
	value,
	disabled,
	placeholder,
	renderItem,
	onChange,
}: PropertySelectProps<T>) {
	return (
		<Select.Root
			ids={{ trigger: id }}
			collection={collection}
			size="sm"
			width="full"
			disabled={disabled}
			value={[value]}
			positioning={{ strategy: "fixed", sameWidth: true }}
			onValueChange={(details) => {
				const next = details.value[0];
				if (!next) return;
				onChange(next);
			}}
		>
			<Select.HiddenSelect />
			<Select.Control>
				<Select.Trigger aria-label={ariaLabel} overflow="hidden">
					<Select.ValueText placeholder={placeholder}>
						<Select.Context>
							{(select) => {
								const selected = select.selectedItems[0] as T | undefined;
								if (!selected) return null;
								return renderItem(selected);
							}}
						</Select.Context>
					</Select.ValueText>
				</Select.Trigger>
				<Select.IndicatorGroup>
					<Select.Indicator />
				</Select.IndicatorGroup>
			</Select.Control>
			<Portal>
				<Select.Positioner>
					<Select.Content>
						{collection.items.map((item) => (
							<Select.Item item={item} key={item.value}>
								{renderItem(item)}
								<Select.ItemIndicator />
							</Select.Item>
						))}
					</Select.Content>
				</Select.Positioner>
			</Portal>
		</Select.Root>
	);
}

function PropertyRow({
	icon: Glyph,
	label,
	htmlFor,
	children,
}: {
	icon: LucideIcon;
	label: string;
	htmlFor: string;
	children: ReactNode;
}) {
	return (
		<Flex
			direction={{ base: "column", sm: "row" }}
			justify={{ sm: "space-between" }}
			align={{ base: "stretch", sm: "center" }}
			gap={{ base: 1, sm: 3 }}
			minH="8"
			w="full"
			minW={0}
		>
			<Box
				asChild
				fontWeight="medium"
				fontSize="sm"
				w={{ base: "full", sm: "44" }}
				flexShrink={{ sm: 0 }}
				whiteSpace={{ base: "normal", sm: "nowrap" }}
				minW={0}
			>
				<label htmlFor={htmlFor}>
					<HStack gap="2">
						<Icon size="sm" color="fg.muted" aria-hidden>
							<Glyph />
						</Icon>
						{label}
					</HStack>
				</label>
			</Box>
			<Box maxW={{ base: "full", sm: "96" }} w="full" minW={0}>
				{children}
			</Box>
		</Flex>
	);
}

function OptionLabel({
	label,
	leading,
	trailing,
}: {
	label: string;
	leading?: ReactNode;
	trailing?: ReactNode;
}) {
	return (
		<HStack gap="2" minW={0} w="full">
			{leading}
			<Text truncate fontSize="sm" flex="1" textAlign="start">
				{label}
			</Text>
			{trailing}
		</HStack>
	);
}

function ColorDot({ hex }: { hex: string | null }) {
	if (!hex) return <Box boxSize="2.5" flexShrink={0} />;
	return (
		<Box boxSize="2.5" rounded="full" bg={hex} flexShrink={0} aria-hidden />
	);
}

export function ItemPropertyRows({
	idPrefix,
	disabled,
	isSignedIn,
	priority,
	onPriorityChange,
	categories,
	categoryId,
	onCategoryChange,
	showAssignee,
	collaborators,
	collaboratorsPending,
	assigneeUserId,
	onAssigneeChange,
	boards,
	moveToBoardId,
	onMoveToBoardChange,
}: {
	/** Prefix for field ids, so two dialogs never share label targets. */
	idPrefix: string;
	disabled?: boolean;
	isSignedIn: boolean;
	priority: Priorities;
	onPriorityChange: (priority: Priorities) => void;
	categories: Array<Category>;
	categoryId: string | null;
	onCategoryChange: (categoryId: string | null) => void;
	showAssignee: boolean;
	collaborators: Array<WorkspaceAccess>;
	collaboratorsPending: boolean;
	assigneeUserId: string | null;
	onAssigneeChange: (assigneeUserId: string | null) => void;
	boards?: Array<Board>;
	moveToBoardId?: string | null;
	onMoveToBoardChange?: (boardId: string | null) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item;
	const boardColors = STATIC_BOARD_COLORS;

	const priorityItems = PRIORITIES_HIGH_TO_LOW.map((level) => ({
		value: String(level),
		priority: level,
		label: t.priorities[PRIORITY_PRESENTATION[level].labelKey],
	}));

	const priorityCollection = createListCollection({ items: priorityItems });

	const categoryItems = [
		{
			value: NO_CATEGORY,
			label: t.category.none,
			hex: null as string | null,
		},
		...categories.map((category) => ({
			value: category.id,
			label: category.name,
			hex:
				boardColors.find((color) => color.id === category.colorTagId)
					?.hexCode ?? null,
		})),
	];
	if (categoryId && !categoryItems.some((item) => item.value === categoryId)) {
		categoryItems.push({ value: categoryId, label: categoryId, hex: null });
	}
	const categoryCollection = createListCollection({ items: categoryItems });

	const assigneeItems = [
		{
			value: UNASSIGNED,
			label: t.assignee.unassigned,
			hex: null as string | null,
			showAvatar: false,
		},
		...collaborators.map((access) => ({
			value: access.userId,
			label: resolveWorkspaceAccessDisplayName(access),
			hex: access.avatarColor?.hexCode ?? null,
			showAvatar: true,
		})),
	];
	if (
		assigneeUserId &&
		!assigneeItems.some((item) => item.value === assigneeUserId)
	) {
		assigneeItems.push({
			value: assigneeUserId,
			label: collaboratorsPending
				? t.assignee.loading
				: t.assignee.formerCollaborator,
			hex: null,
			showAvatar: false,
		});
	}
	const assigneeCollection = createListCollection({ items: assigneeItems });

	const boardItems = [
		{
			value: KEEP_BOARD,
			label: t.move.keepOnBoard,
			hex: null as string | null,
		},
		...(boards ?? []).map((board) => ({
			value: board.id,
			label: board.name,
			hex: board.boardColor.hexCode,
		})),
	];
	const boardCollection = createListCollection({ items: boardItems });

	return (
		<Flex direction="column" gap={2} w="full" minW={0}>
			<PropertyRow
				icon={Flag}
				label={t.priority.heading}
				htmlFor={`${idPrefix}-priority`}
			>
				<PropertySelect
					id={`${idPrefix}-priority`}
					ariaLabel={t.priority.heading}
					collection={priorityCollection}
					value={String(priority)}
					disabled={disabled}
					renderItem={(item) => {
						const presentation = PRIORITY_PRESENTATION[item.priority];
						const Glyph = presentation.icon;
						return (
							<OptionLabel
								label={item.label}
								leading={
									<Icon size="sm" color={presentation.color} flexShrink={0}>
										<Glyph />
									</Icon>
								}
							/>
						);
					}}
					onChange={(next) => {
						const parsed = Number(next);
						if (isPriority(parsed)) onPriorityChange(parsed);
					}}
				/>
			</PropertyRow>

			<Box w="full">
				<PropertyRow
					icon={Tag}
					label={t.category.heading}
					htmlFor={`${idPrefix}-category`}
				>
					<PropertySelect
						id={`${idPrefix}-category`}
						ariaLabel={t.category.heading}
						collection={categoryCollection}
						value={categoryId ?? NO_CATEGORY}
						disabled={disabled || !isSignedIn}
						renderItem={(item) => (
							<OptionLabel
								label={item.label}
								leading={<ColorDot hex={item.hex} />}
							/>
						)}
						onChange={(next) => {
							onCategoryChange(next === NO_CATEGORY ? null : next);
						}}
					/>
				</PropertyRow>
				{!isSignedIn && (
					<Text pt={1} fontSize="sm" color="fg.muted">
						{t.category.signedOutPrompt}{" "}
						<ChakraLink asChild textDecoration="underline" fontWeight="medium">
							<Link to="/sign-up">{t.category.signUpLink}</Link>
						</ChakraLink>{" "}
						{t.category.signedOutSuffix}
					</Text>
				)}
				{isSignedIn && categories.length === 0 && (
					<Text pt={1} fontSize="sm" color="fg.muted">
						{t.category.emptyState}{" "}
						<Button
							unstyled
							aria-description={t.category.settingsLinkAria}
							onPointerEnter={() => prefetchSettingsMenu()}
							onFocus={() => prefetchSettingsMenu()}
							onClick={() => void openSettingsMenu("categories")}
							style={{
								textDecoration: "underline",
								fontWeight: 500,
								cursor: "pointer",
							}}
						>
							{t.category.settingsLink}
						</Button>{" "}
						{t.category.emptyStateSuffix}
					</Text>
				)}
			</Box>

			{showAssignee && (
				<Box w="full">
					<PropertyRow
						icon={UserRound}
						label={t.assignee.heading}
						htmlFor={`${idPrefix}-assignee`}
					>
						<PropertySelect
							id={`${idPrefix}-assignee`}
							ariaLabel={t.assignee.heading}
							collection={assigneeCollection}
							value={assigneeUserId ?? UNASSIGNED}
							disabled={disabled}
							renderItem={(item) => (
								<OptionLabel
									label={item.label}
									leading={
										item.showAvatar ? (
											<CollaboratorAvatar
												size="xs"
												name={item.label}
												avatarUrl={undefined}
												hexCode={item.hex ?? undefined}
											/>
										) : undefined
									}
								/>
							)}
							onChange={(next) => {
								onAssigneeChange(next === UNASSIGNED ? null : next);
							}}
						/>
					</PropertyRow>
					{!collaboratorsPending && collaborators.length === 0 && (
						<Text pt={1} fontSize="sm" color="fg.muted">
							{t.assignee.empty}
						</Text>
					)}
				</Box>
			)}

			{boards && boards.length > 0 && (
				<PropertyRow
					icon={Forward}
					label={t.move.dialogTitle}
					htmlFor={`${idPrefix}-board`}
				>
					<PropertySelect
						id={`${idPrefix}-board`}
						ariaLabel={t.move.dialogTitle}
						collection={boardCollection}
						value={moveToBoardId ?? KEEP_BOARD}
						disabled={disabled}
						renderItem={(item) => (
							<OptionLabel
								label={item.label}
								leading={item.hex ? <ColorDot hex={item.hex} /> : undefined}
							/>
						)}
						onChange={(next) => {
							onMoveToBoardChange?.(next === KEEP_BOARD ? null : next);
						}}
					/>
				</PropertyRow>
			)}
		</Flex>
	);
}

/** "Add to" select for the new-item dialog: boards and the archive. */
export function NewItemDestinationRow({
	idPrefix,
	options,
	value,
	onChange,
}: {
	idPrefix: string;
	options: ReadonlyArray<NewItemDestination>;
	value: string;
	onChange: (value: string) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.new;
	const collection = createListCollection({
		items: options.map((option) => ({
			...option,
			label: option.isArchive ? t.archiveDestination : option.label,
		})),
	});

	return (
		<PropertyRow
			icon={Forward}
			label={t.destinationLabel}
			htmlFor={`${idPrefix}-destination`}
		>
			<PropertySelect
				id={`${idPrefix}-destination`}
				ariaLabel={t.destinationLabel}
				collection={collection}
				value={value}
				renderItem={(item) => (
					<OptionLabel
						label={item.label}
						leading={
							item.isArchive ? (
								<Icon size="xs" color="fg.muted" flexShrink={0}>
									<Archive />
								</Icon>
							) : (
								<ColorDot hex={item.hex} />
							)
						}
					/>
				)}
				onChange={onChange}
			/>
		</PropertyRow>
	);
}
