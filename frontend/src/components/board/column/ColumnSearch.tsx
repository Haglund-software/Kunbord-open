import { Input } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { useEffect, useRef } from "react";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { useBoardSearch } from "../state/boardSearch";
import { ColumnPanel } from "./ColumnPanel";

interface ColumnSearchProps {
	boardId: string;
}

/** A board's search box, which takes the focus when it opens. */
export function ColumnSearch({ boardId }: ColumnSearchProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].itemContainer;
	const search = useBoardSearch(boardId);

	const inputRef = useRef<HTMLInputElement | null>(null);
	useEffect(() => {
		if (!search.isOpen) return;
		queueMicrotask(() => inputRef.current?.focus());
	}, [search.isOpen]);

	return (
		<ColumnPanel isOpen={search.isOpen}>
			<Input
				ref={inputRef}
				size={{ mdDown: "sm", md: "md", xl: "md" }}
				placeholder={t.itemSearchPlaceholder}
				value={search.query}
				onChange={(event) => search.setQuery(event.target.value)}
			/>
		</ColumnPanel>
	);
}
