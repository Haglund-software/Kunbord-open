import { Badge, Heading, Presence, Separator, Text } from "@chakra-ui/react";
import { Box } from "@chakra-ui/react/box";
import { useAtomValue } from "jotai";
import { translations } from "@/i18n/translations";
import { useBoard, useBoardItemsStatus } from "@/lib/hooks/boardsStore";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { useBoardSettings } from "../BoardSettings";
import { useVisibleItems } from "../state/visibleItems";

interface ColumnHeaderProps {
	boardId: string;
	boardColor: string;
}

/** A board's name, description and item count. */
export function ColumnHeader({ boardId, boardColor }: ColumnHeaderProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].itemContainer;
	const { showItemCount, showBoardDescription } = useBoardSettings();
	const board = useBoard(boardId);
	const visibleItems = useVisibleItems(boardId);
	const itemsLoaded = useBoardItemsStatus(boardId) === "ready";
	const showDescription = showBoardDescription && !!board?.description;

	return (
		<>
			<Heading
				as="h3"
				w="full"
				mt={2}
				mb={showDescription ? 1 : 2}
				textAlign="start"
				fontSize="clamp(1.25rem, 1.053rem + 0.789vw, 2rem)"
				fontWeight="semibold"
				color="fg"
				display="flex"
				alignItems="center"
				gap="2"
			>
				<Box as="span" minW="0">
					{board?.name ?? ""}
				</Box>
			</Heading>
			<Presence present={showDescription} lazyMount unmountOnExit>
				<Text
					fontSize="clamp(0.8125rem, 0.7822rem + 0.0971vw, 0.9375rem)"
					color="fg.muted"
					mb={2}
					lineClamp={2}
				>
					{board?.description}
				</Text>
			</Presence>

			<Separator color={boardColor} mb={3} />

			<Presence present={showItemCount} lazyMount unmountOnExit>
				<Badge
					// Keeps its place meanwhile, so the buttons below don't jump.
					visibility={itemsLoaded ? undefined : "hidden"}
					float="right"
					mb="2"
					variant="subtle"
					size="md"
					fontVariantNumeric="tabular-nums"
					color="fg.muted"
					title={t.itemCountBadgeTitle}
				>
					{visibleItems.length}
				</Badge>
			</Presence>
		</>
	);
}
