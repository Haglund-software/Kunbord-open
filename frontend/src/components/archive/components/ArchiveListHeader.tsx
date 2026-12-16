import { Box, Checkbox, Flex, Grid, Text } from "@chakra-ui/react";
import type { Locale } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import { archiveGridColumns } from "./archiveColumns";

interface ArchiveListHeaderProps {
	locale: Locale;
	isShared: boolean;
	selectable: boolean;
	/** Selection state of the rows on the current page. */
	pageSelection: boolean | "indeterminate";
	onTogglePage: (checked: boolean) => void;
	totalLabel: string;
}

/** Select-all for the page plus column labels (desktop) or the item count (mobile). */
export function ArchiveListHeader({
	locale,
	isShared,
	selectable,
	pageSelection,
	onTogglePage,
	totalLabel,
}: ArchiveListHeaderProps) {
	const t = translations[locale].archive;
	const label = {
		fontSize: "xs",
		fontWeight: "medium",
		color: "fg.muted",
	} as const;

	return (
		<Flex
			align="center"
			gap="3"
			px={{ base: 3, lg: 4 }}
			py="2"
			borderBottomWidth="1px"
			borderColor="border.muted"
			bg="bg.subtle"
		>
			{selectable && (
				<Checkbox.Root
					size={{ base: "md", lg: "sm" }}
					checked={pageSelection}
					onCheckedChange={(details) => onTogglePage(details.checked === true)}
					aria-label={t.selectAllAria}
				>
					<Checkbox.HiddenInput />
					<Checkbox.Control />
				</Checkbox.Root>
			)}
			<Text hideFrom="lg" {...label}>
				{totalLabel}
			</Text>
			<Grid
				hideBelow="lg"
				flex="1"
				templateColumns={archiveGridColumns(isShared)}
				columnGap="4"
			>
				<Text {...label}>{t.colItem}</Text>
				<Text {...label}>{t.colDetails}</Text>
				<Text {...label}>{t.colSourceBoard}</Text>
				{isShared && <Text {...label}>{t.colArchivedBy}</Text>}
				<Box>
					<Text {...label}>{t.colArchivedAt}</Text>
				</Box>
			</Grid>
		</Flex>
	);
}
