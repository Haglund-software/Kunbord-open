import { useEffect, useState } from "react";

/**
 * Dialogs, menus and lists handle Escape themselves; it should not also leave
 * focus mode.
 */
const ESCAPE_OWNER_SELECTOR =
	'[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/** One board's focus button. */
export interface BoardFocusControl {
	isFocused: boolean;
	toggle: () => void;
}

/**
 * Focus mode: one board shown alone, on any screen size. It ends when the
 * board is deleted, or on Escape. Starts off with each mount, so key the
 * caller by workspace to start every workspace without it.
 */
export function useBoardFocus(boardIds: ReadonlyArray<string>): {
	focusedId: string | undefined;
	/** Undefined when focus mode isn't offered: there's only one board. */
	controlFor: (boardId: string) => BoardFocusControl | undefined;
} {
	const [chosenId, setChosenId] = useState<string | null>(null);
	const focusedId =
		chosenId !== null && boardIds.includes(chosenId) ? chosenId : undefined;
	const canFocus = boardIds.length > 1;
	const isFocusMode = focusedId !== undefined;

	useEffect(() => {
		if (!isFocusMode) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented) return;
			if (
				event.target instanceof Element &&
				event.target.closest(ESCAPE_OWNER_SELECTOR)
			) {
				return;
			}
			setChosenId(null);
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isFocusMode]);

	return {
		focusedId,
		controlFor: (boardId) => {
			if (!canFocus) return undefined;
			const isFocused = focusedId === boardId;
			return {
				isFocused,
				toggle: () => setChosenId(isFocused ? null : boardId),
			};
		},
	};
}
