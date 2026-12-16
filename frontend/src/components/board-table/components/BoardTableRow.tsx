import { Box, Checkbox, Flex, Grid, Text } from "@chakra-ui/react";
import { ColorDotChip, ItemPriorityChip } from "@/components/item/ItemChips";
import { ItemMenu } from "@/components/item/ItemMenu";
import { ItemAssigneeChip } from "@/components/ui/board/AssigneePicker";
import type { Locale } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import type { Category } from "@/lib/types/category";
import { Priorities } from "@/lib/types/item";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import type { BoardTableRow as Row } from "../lib/boardTableList";
import { boardTableGridColumns } from "./boardTableColumns";

interface BoardTableRowProps {
	row: Row;
	locale: Locale;
	categories: Array<Category>;
	isShared: boolean;
	collaborators: Array<WorkspaceAccess>;
	collaboratorsPending: boolean;
	showMenu: boolean;
	selectable: boolean;
	selected: boolean;
	onToggle: () => void;
}

const EMPTY = (
	<Text as="span" color="fg.subtle">
		—
	</Text>
);

function BoardLabel({ name, hex }: { name: string; hex: string | null }) {
	return (
		<Flex align="center" gap="1.5" minW="0">
			<Box
				boxSize="2"
				rounded="full"
				flexShrink={0}
				bg={hex ?? "fg.subtle"}
				aria-hidden
			/>
			<Text truncate>{name}</Text>
		</Flex>
	);
}

/**
 * One board item. Below `lg` it stacks into a card-like row that never
 * scrolls sideways; from `lg` the same data lines up with the header.
 */
export function BoardTableRow({
	row,
	locale,
	categories,
	isShared,
	collaborators,
	collaboratorsPending,
	showMenu,
	selectable,
	selected,
	onToggle,
}: BoardTableRowProps) {
	const t = translations[locale].boardTable;
	const { item, board, category } = row;
	const description = item.description.trim();
	const hasPriority = item.priority !== Priorities.None;

	const chips =
		hasPriority || category ? (
			<Flex gap="1" wrap="wrap" align="center">
				{hasPriority && <ItemPriorityChip itemPriority={item.priority} />}
				{category && (
					<ColorDotChip name={category.name} hexCode={category.hex} />
				)}
			</Flex>
		) : null;

	const assignee =
		isShared && (item.assigneeUserId || item.assigneeIsFormer) ? (
			<ItemAssigneeChip
				assigneeUserId={item.assigneeUserId}
				isFormer={item.assigneeIsFormer}
				collaborators={collaborators}
				accessPending={collaboratorsPending}
			/>
		) : null;

	return (
		<Flex
			as="li"
			// The menu button sets the row height on desktop, so center there.
			align={{ base: "flex-start", lg: "center" }}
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
				<Box
					pt={{ base: "0.5", lg: "0" }}
					onClick={(event) => event.stopPropagation()}
				>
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
					base: showMenu ? "minmax(0, 1fr) auto" : "minmax(0, 1fr)",
					lg: boardTableGridColumns(isShared, showMenu),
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

				{showMenu && (
					// Beside the name on mobile, last column on desktop. The row
					// toggles selection, so keep menu clicks to the menu.
					<Box
						gridColumn={{ base: "2", lg: "-2 / -1" }}
						gridRow="1"
						justifySelf="end"
						alignSelf={{ base: "start", lg: "center" }}
						me="-2"
						mt={{ base: "-1.5", lg: "0" }}
						onClick={(event) => event.stopPropagation()}
					>
						<ItemMenu
							placement="cell"
							boardId={board.id}
							itemId={item.id}
							categories={categories}
						/>
					</Box>
				)}

				{/* Mobile: chips, then one muted meta line. */}
				<Box hideFrom="lg" minW="0" gridColumn="1 / -1">
					{chips}
					<Flex
						mt={chips ? 2 : 0}
						gap="2"
						align="center"
						wrap="wrap"
						fontSize="xs"
						color="fg.muted"
					>
						<BoardLabel name={board.name} hex={board.hex} />
						{assignee}
					</Flex>
				</Box>

				{/* Desktop: one cell per column. */}
				<Box hideBelow="lg" minW="0" fontSize="sm" color="fg.muted">
					<BoardLabel name={board.name} hex={board.hex} />
				</Box>
				<Box hideBelow="lg" minW="0">
					{chips ?? EMPTY}
				</Box>
				{isShared && (
					<Box hideBelow="lg" minW="0">
						{assignee ?? EMPTY}
					</Box>
				)}
			</Grid>
		</Flex>
	);
}
