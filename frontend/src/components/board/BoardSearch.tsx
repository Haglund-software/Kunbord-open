import { CloseButton, Input, InputGroup } from "@chakra-ui/react";
import { Box } from "@chakra-ui/react/box";
import { useAtom, useAtomValue } from "jotai";
import { Search } from "lucide-react";
import type { KeyboardEvent } from "react";
import { useRef } from "react";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { searchMatcherAtom, searchQueryAtom } from "./state/boardSearch";
import { useIsItemDragActive } from "./state/itemDrag";

/** Filters the cards on every board while the user types. */
export function BoardSearch() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].itemContainer;
	const [query, setQuery] = useAtom(searchQueryAtom);
	const isLive = useAtomValue(searchMatcherAtom) !== null;
	const isDragActive = useIsItemDragActive();
	const inputRef = useRef<HTMLInputElement | null>(null);
	const liveColor = isLive ? "border.info" : undefined;

	const clearOnEscape = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || query === "") return;
		// This Escape cancelled a drag, or ends an input method's composition.
		if (event.defaultPrevented || event.nativeEvent.isComposing) return;
		// Not out of focus mode too (see useBoardFocus).
		event.preventDefault();
		setQuery("");
	};

	return (
		<Box as="search" flex="1" minW="0" maxW={{ lg: "sm" }}>
			<InputGroup
				startElement={<Search size={16} />}
				startElementProps={{ color: liveColor }}
				endElement={
					query ? (
						<CloseButton
							size="xs"
							me="-2"
							aria-label={t.clearItemSearch}
							onClick={() => {
								setQuery("");
								inputRef.current?.focus();
							}}
						/>
					) : undefined
				}
			>
				<Input
					ref={inputRef}
					size="sm"
					// iPhones zoom in on a field with text smaller than 16px.
					fontSize={{ base: "md", lg: "sm" }}
					enterKeyHint="search"
					autoComplete="off"
					autoCorrect="off"
					autoCapitalize="none"
					spellCheck={false}
					placeholder={t.itemSearchPlaceholder}
					aria-label={t.itemSearchPlaceholder}
					borderColor={liveColor}
					// The focus ring covers the border while the user types.
					focusRingColor={liveColor}
					value={query}
					// The cards on a board mustn't change while one is dragged.
					readOnly={isDragActive}
					onChange={(event) => setQuery(event.currentTarget.value)}
					onKeyDown={clearOnEscape}
				/>
			</InputGroup>
		</Box>
	);
}
