import { useAtomValue } from "jotai";
import { ListEmptyState } from "@/components/ui/list/ListEmptyState";
import { translations } from "@/i18n/translations";
import { useRetryBoardItems } from "@/lib/hooks/useRetryBoardItems";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** Shown in place of a column's cards when they failed to load. */
export function ColumnLoadFailed({ boardId }: { boardId: string }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale];
	const retry = useRetryBoardItems();

	return (
		<ListEmptyState
			variant="error"
			title={t.itemContainer.loadFailedHeading}
			description={t.itemContainer.loadFailedBody}
			action={{
				label: t.common.error.retry,
				onClick: () => retry([boardId]),
			}}
		/>
	);
}
