import { createFileRoute } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { useEffect } from "react";
import BoardIndexComponent from "@/components/board/BoardIndexComponent";
import { translations } from "@/i18n/translations";
import { appViewSelectorAtom } from "@/utils/jotai/PrivateBoards";

/** The board at `/`. The archive is the other view of this page, switched in the app header. */
export const Route = createFileRoute("/_app/")({
	head: () => ({
		meta: [
			{ title: translations.en.common.nav.boardPageTitle },
			{ name: "robots", content: "noindex, nofollow" },
		],
	}),
	component: BoardPage,
});

function BoardPage() {
	const mode = useAtomValue(appViewSelectorAtom);

	useEffect(() => {
		if (mode !== "archive") return;
		document.title = translations.en.common.nav.archivePageTitle;
		return () => {
			document.title = translations.en.common.nav.boardPageTitle;
		};
	}, [mode]);

	return <BoardIndexComponent />;
}
