import { Button, HStack } from "@chakra-ui/react";
import { useMatch, useNavigate } from "@tanstack/react-router";
import { useAtom, useAtomValue } from "jotai";
import { Archive, SquareKanban } from "lucide-react";
import { addTransitionType, startTransition } from "react";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";
import type { AppView } from "@/utils/jotai/PrivateBoards";
import { appViewSelectorAtom } from "@/utils/jotai/PrivateBoards";

const viewOrder: Record<AppView, number> = {
	kanban: 0,
	archive: 1,
};

function viewTransitionType(current: AppView, next: AppView) {
	if (viewOrder[next] > viewOrder[current]) return "to-right";
	if (viewOrder[next] < viewOrder[current]) return "to-left";
	return null;
}

export function selectAppView(
	current: AppView,
	next: AppView,
	setAppViewSelector: (mode: AppView) => void,
) {
	// Board and archive differ in height, and the top bar scrolls with the page.
	// Start the new view at the top, like a route change, so the bars never jump
	// and both slide snapshots share the same origin.
	if (next !== current) window.scrollTo({ top: 0, behavior: "instant" });
	startTransition(() => {
		const type = viewTransitionType(current, next);
		if (type) addTransitionType(type);
		setAppViewSelector(next);
	});
}

/**
 * Board or archive while on the board page (`/`), of which they are views; null on other pages.
 */
export function useCurrentAppView(): AppView | null {
	const appView = useAtomValue(appViewSelectorAtom);
	const onBoardRoute =
		useMatch({
			from: "/_app/",
			shouldThrow: false,
			select: () => true,
		}) ?? false;
	return onBoardRoute ? appView : null;
}

/**
 * The board/archive switch of the app's bars. Off the board page it goes there, as
 * only setting the view would change nothing on screen.
 */
export function useAppViewSwitch(): {
	current: AppView | null;
	select: (next: AppView) => void;
} {
	const current = useCurrentAppView();
	const [appView, setAppView] = useAtom(appViewSelectorAtom);
	const navigate = useNavigate();

	const select = (next: AppView) => {
		if (current) {
			selectAppView(appView, next, setAppView);
			return;
		}
		setAppView(next);
		void navigate({ to: "/" });
	};

	return { current, select };
}

/**
 * Desktop header: icon segments, label only on the active one. Off the board
 * neither is active, so both are labeled.
 */
export function ViewModeSegments() {
	const { current: appViewSelector, select: selectView } = useAppViewSwitch();
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.nav;
	const showLabel = (mode: AppView) =>
		appViewSelector === null || appViewSelector === mode;

	return (
		<HStack
			role="group"
			aria-label={t.viewSwitcherAria}
			gap="0"
			flex="none"
			minW="max-content"
			borderWidth="1px"
			borderColor="border"
			rounded="md"
			overflow="hidden"
		>
			<Button
				variant={appViewSelector === "kanban" ? "subtle" : "ghost"}
				size="sm"
				rounded="none"
				px="2"
				aria-label={t.viewBoard}
				aria-pressed={appViewSelector === "kanban"}
				onClick={() => selectView("kanban")}
			>
				<SquareKanban />
				{showLabel("kanban") ? t.viewBoard : null}
			</Button>
			<Button
				variant={appViewSelector === "archive" ? "subtle" : "ghost"}
				size="sm"
				rounded="none"
				px="2"
				aria-label={t.archiveView}
				aria-pressed={appViewSelector === "archive"}
				onClick={() => selectView("archive")}
			>
				<Archive />
				{showLabel("archive") ? t.archiveView : null}
			</Button>
		</HStack>
	);
}
