import {
	Box,
	Button,
	Link as ChakraLink,
	Flex,
	HStack,
	Icon,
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
import { translations } from "@/i18n/translations";
import type { NewItemDestination } from "@/lib/newItemDestinations";
import type { Board } from "@/lib/types/board";
import type { Category } from "@/lib/types/category";
import type { Priorities } from "@/lib/types/item";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";
import {
	AssigneeSelect,
	CategorySelect,
	ColorDot,
	OptionLabel,
	PrioritySelect,
	PropertySelect,
} from "./ItemPropertySelects";

const KEEP_BOARD = "__keep__";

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

	return (
		<Flex direction="column" gap={2} w="full" minW={0}>
			<PropertyRow
				icon={Flag}
				label={t.priority.heading}
				htmlFor={`${idPrefix}-priority`}
			>
				<PrioritySelect
					id={`${idPrefix}-priority`}
					value={priority}
					disabled={disabled}
					onChange={onPriorityChange}
				/>
			</PropertyRow>

			<Box w="full">
				<PropertyRow
					icon={Tag}
					label={t.category.heading}
					htmlFor={`${idPrefix}-category`}
				>
					<CategorySelect
						id={`${idPrefix}-category`}
						categories={categories}
						value={categoryId}
						disabled={disabled || !isSignedIn}
						onChange={onCategoryChange}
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
						<AssigneeSelect
							id={`${idPrefix}-assignee`}
							collaborators={collaborators}
							collaboratorsPending={collaboratorsPending}
							value={assigneeUserId}
							disabled={disabled}
							onChange={onAssigneeChange}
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
						options={boardItems}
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
	const destinations = options.map((option) => ({
		...option,
		label: option.isArchive ? t.archiveDestination : option.label,
	}));

	return (
		<PropertyRow
			icon={Forward}
			label={t.destinationLabel}
			htmlFor={`${idPrefix}-destination`}
		>
			<PropertySelect
				id={`${idPrefix}-destination`}
				ariaLabel={t.destinationLabel}
				options={destinations}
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
