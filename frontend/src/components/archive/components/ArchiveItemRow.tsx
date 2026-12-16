import { Box, Checkbox, Flex, Grid, Text } from "@chakra-ui/react";
import { ColorDotChip, ItemPriorityChip } from "@/components/item/ItemChips";
import { ItemAssigneeChip } from "@/components/ui/board/AssigneePicker";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import type { Locale } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import type { ArchivedItem } from "@/lib/types/archive";
import type { Category } from "@/lib/types/category";
import { Priorities } from "@/lib/types/item";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import { formatArchivedAt } from "../lib/archiveList";
import { archiveGridColumns } from "./archiveColumns";

interface ArchiveItemRowProps {
	item: ArchivedItem;
	locale: Locale;
	categories: Array<Category>;
	isShared: boolean;
	collaborators: Array<WorkspaceAccess>;
	collaboratorsPending: boolean;
	selectable: boolean;
	selected: boolean;
	onToggle: () => void;
}

const EMPTY = (
	<Text as="span" color="fg.subtle">
		—
	</Text>
);

/**
 * One archived item. Below `lg` it stacks into a card-like row that never
 * scrolls sideways; from `lg` the same data lines up with the list header.
 */
export function ArchiveItemRow({
	item,
	locale,
	categories,
	isShared,
	collaborators,
	collaboratorsPending,
	selectable,
	selected,
	onToggle,
}: ArchiveItemRowProps) {
	const t = translations[locale].archive;
	const category = categories.find((c) => c.id === item.categoryId);
	const categoryHex = STATIC_BOARD_COLORS.find(
		(color) => color.id === category?.colorTagId,
	)?.hexCode;
	const archivedAt = formatArchivedAt(item.archivedAt, locale);
	const description = item.description.trim();
	const hasChips = item.priority !== Priorities.None || category != null;

	const chips = hasChips ? (
		<Flex gap="1" wrap="wrap" align="center">
			{item.priority !== Priorities.None && (
				<ItemPriorityChip itemPriority={item.priority} />
			)}
			{category && <ColorDotChip name={category.name} hexCode={categoryHex} />}
		</Flex>
	) : null;

	const archivedBy =
		isShared && (item.archivedByUserId || item.archivedByIsFormer) ? (
			<ItemAssigneeChip
				assigneeUserId={item.archivedByUserId}
				isFormer={item.archivedByIsFormer}
				collaborators={collaborators}
				accessPending={collaboratorsPending}
			/>
		) : null;

	return (
		<Flex
			as="li"
			align="flex-start"
			gap="3"
			px={{ base: 3, lg: 4 }}
			py="3"
			borderBottomWidth="1px"
			borderColor="border.muted"
			_last={{ borderBottomWidth: 0 }}
			bg={selected ? "bg.muted" : undefined}
			_hover={
				selectable ? { bg: selected ? "bg.muted" : "bg.subtle" } : undefined
			}
			cursor={selectable ? "pointer" : undefined}
			onClick={selectable ? onToggle : undefined}
			transition="background 0.15s"
		>
			{selectable && (
				// The row toggles too; stop the click so it doesn't toggle twice.
				<Box pt="0.5" onClick={(event) => event.stopPropagation()}>
					<Checkbox.Root
						size={{ base: "md", lg: "sm" }}
						checked={selected}
						onCheckedChange={onToggle}
						aria-label={t.selectRowAria(item.name)}
					>
						<Checkbox.HiddenInput />
						<Checkbox.Control />
					</Checkbox.Root>
				</Box>
			)}

			<Grid
				flex="1"
				minW="0"
				templateColumns={{
					base: "minmax(0, 1fr)",
					lg: archiveGridColumns(isShared),
				}}
				columnGap="4"
				rowGap="2"
				alignItems={{ lg: "center" }}
			>
				<Box minW="0">
					<Text fontWeight="medium" color="fg" lineClamp={{ base: 2, lg: 1 }}>
						{item.name}
					</Text>
					{description && (
						<Text
							fontSize="sm"
							color="fg.muted"
							lineClamp={{ base: 2, lg: 1 }}
							mt="0.5"
						>
							{description}
						</Text>
					)}
				</Box>

				{/* Mobile: chips, then one muted line of metadata. */}
				<Box hideFrom="lg" minW="0">
					{chips}
					<Flex
						mt={chips ? 2 : 0}
						gap="2"
						align="center"
						wrap="wrap"
						fontSize="xs"
						color="fg.muted"
					>
						{item.sourceBoardName && (
							<Text truncate>{t.fromBoard(item.sourceBoardName)}</Text>
						)}
						{item.sourceBoardName && <Text aria-hidden>·</Text>}
						<Text>{archivedAt}</Text>
						{archivedBy}
					</Flex>
				</Box>

				{/* Desktop: one cell per column. */}
				<Box hideBelow="lg" minW="0">
					{chips ?? EMPTY}
				</Box>
				<Text hideBelow="lg" fontSize="sm" color="fg.muted" truncate>
					{item.sourceBoardName ?? EMPTY}
				</Text>
				{isShared && (
					<Box hideBelow="lg" minW="0">
						{archivedBy ?? EMPTY}
					</Box>
				)}
				<Text hideBelow="lg" fontSize="sm" color="fg.muted">
					{archivedAt}
				</Text>
			</Grid>
		</Flex>
	);
}
