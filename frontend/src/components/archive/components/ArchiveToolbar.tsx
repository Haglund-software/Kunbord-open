import {
	CloseButton,
	Input,
	InputGroup,
	NativeSelect,
	Stack,
} from "@chakra-ui/react";
import { Search } from "lucide-react";
import type { Locale } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import type { ArchiveSort } from "../lib/archiveList";
import { ARCHIVE_SORTS } from "../lib/archiveList";

export function ArchiveToolbar({
	locale,
	search,
	onSearchChange,
	sort,
	onSortChange,
}: {
	locale: Locale;
	search: string;
	onSearchChange: (value: string) => void;
	sort: ArchiveSort;
	onSortChange: (sort: ArchiveSort) => void;
}) {
	const t = translations[locale].archive;
	const sortLabels: Record<ArchiveSort, string> = {
		newest: t.sortNewest,
		oldest: t.sortOldest,
		name: t.sortName,
		priority: t.sortPriority,
	};

	return (
		<Stack direction={{ base: "column", sm: "row" }} gap="2">
			<InputGroup
				flex="1"
				maxW={{ sm: "sm" }}
				startElement={<Search size={16} />}
				endElement={
					search ? (
						<CloseButton
							size="xs"
							me="-2"
							aria-label={t.clearSearch}
							onClick={() => onSearchChange("")}
						/>
					) : undefined
				}
			>
				<Input
					enterKeyHint="search"
					size="sm"
					value={search}
					placeholder={t.searchPlaceholder}
					aria-label={t.searchPlaceholder}
					onChange={(event) => onSearchChange(event.currentTarget.value)}
				/>
			</InputGroup>
			<NativeSelect.Root
				size="sm"
				w={{ base: "full", sm: "44" }}
				ms={{ sm: "auto" }}
			>
				<NativeSelect.Field
					aria-label={t.sortLabel}
					value={sort}
					onChange={(event) =>
						onSortChange(event.currentTarget.value as ArchiveSort)
					}
				>
					{ARCHIVE_SORTS.map((value) => (
						<option key={value} value={value}>
							{sortLabels[value]}
						</option>
					))}
				</NativeSelect.Field>
				<NativeSelect.Indicator />
			</NativeSelect.Root>
		</Stack>
	);
}
