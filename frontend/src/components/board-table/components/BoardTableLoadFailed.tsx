import { Alert, Button } from "@chakra-ui/react";
import { useState } from "react";
import type { Locale } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import type { BoardItemsStatus } from "@/lib/hooks/boardsStore";
import { useRetryBoardItems } from "@/lib/hooks/useRetryBoardItems";
import type { BoardHeader } from "@/lib/types/board";

/** Above the rows that did load: which boards' items are missing, with a retry. */
export function BoardTableLoadFailed({
	locale,
	boards,
	itemsStatus,
}: {
	locale: Locale;
	/** The boards the table shows. */
	boards: ReadonlyArray<BoardHeader>;
	itemsStatus: Readonly<Record<string, BoardItemsStatus>>;
}) {
	const t = translations[locale];
	const retryItems = useRetryBoardItems();
	// A board that is asked for again counts as loading. It stays listed until
	// its items are here, so the retry shows that it is working.
	const [retriedIds, setRetriedIds] = useState<ReadonlyArray<string>>([]);
	const isRetrying = ({ id }: BoardHeader) =>
		itemsStatus[id] === "loading" && retriedIds.includes(id);

	const missing = boards.filter(
		(board) => itemsStatus[board.id] === "failed" || isRetrying(board),
	);
	if (missing.length === 0) return null;

	const names = new Intl.ListFormat(locale, { type: "conjunction" }).format(
		missing.map((board) => board.name),
	);

	const retry = () => {
		const ids = missing.map((board) => board.id);
		setRetriedIds(ids);
		retryItems(ids);
	};

	return (
		<Alert.Root
			status="warning"
			role="alert"
			size="sm"
			rounded="none"
			alignItems="center"
		>
			<Alert.Indicator />
			<Alert.Title flex="1" minW="0" overflowWrap="anywhere">
				{t.boardTable.loadFailed(names)}
			</Alert.Title>
			<Button
				size="xs"
				variant="outline"
				flex="none"
				loading={missing.some(isRetrying)}
				loadingText={t.common.error.retry}
				onClick={retry}
			>
				{t.common.error.retry}
			</Button>
		</Alert.Root>
	);
}
