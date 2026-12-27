import { Button, CloseButton, Dialog, Portal, Text } from "@chakra-ui/react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { Archive } from "lucide-react";
import { useEffect, useState } from "react";
import { translations } from "@/i18n/translations";
import { useBoards } from "@/lib/hooks/boardsStore";
import { useBoardActions } from "@/lib/hooks/useBoardActions";
import {
	useMultiselectMode,
	useSelectedItemIds,
} from "@/utils/hooks/useMultiselectMode";
import { LocaleAtom } from "@/utils/jotai/Locale";
import type { MultiselectAction } from "@/utils/jotai/Multiselect";
import {
	multiselectActionRequestAtom,
	multiselectHostReadyAtom,
} from "@/utils/jotai/Multiselect";
import { BulkChangePicker } from "./BulkChangePicker";

/**
 * Runs bulk actions requested from the mobile dock or the desktop toolbar.
 * Mount on the board, inside a `BoardSettingsProvider`.
 */
export function MultiselectActionHost() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.multiselect;
	const [action, setAction] = useAtom(multiselectActionRequestAtom);
	const setHostReady = useSetAtom(multiselectHostReadyAtom);
	const selectedIds = useSelectedItemIds();
	const boards = useBoards() ?? [];
	const { archiveItems } = useBoardActions();
	const { isActive } = useMultiselectMode();
	const [archivePending, setArchivePending] = useState(false);

	useEffect(() => {
		setHostReady(true);
		return () => {
			setHostReady(false);
			setAction(null);
		};
	}, [setHostReady, setAction]);

	useEffect(() => {
		if (!isActive) setAction(null);
	}, [isActive, setAction]);

	const selectedItems = boards
		.flatMap((board) => board.items)
		.filter((item) => selectedIds.has(item.id));
	const count = selectedItems.length;
	const close = () => setAction(null);

	const archiveSelected = async () => {
		setArchivePending(true);
		try {
			await archiveItems(selectedIds);
		} finally {
			setArchivePending(false);
			close();
		}
	};

	const titles: Record<MultiselectAction, string> = {
		category: t.setCategory,
		priority: t.setPriority,
		assignee: t.setAssignee,
		archive: t.archiveTitle,
	};

	return (
		<Dialog.Root
			open={action != null && count > 0}
			onOpenChange={(e) => {
				if (!e.open && !archivePending) close();
			}}
			placement={{ base: "bottom", md: "center" }}
			lazyMount
			unmountOnExit
		>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content mx="2">
						<Dialog.Header flexDirection="column" alignItems="flex-start">
							<Dialog.Title>{action && titles[action]}</Dialog.Title>
							<Text fontSize="sm" color="fg.muted">
								{t.itemSelected(count)}
							</Text>
						</Dialog.Header>
						<Dialog.Body pb="6">
							{action === "archive" && (
								<Text color="fg.muted">{t.archiveBody(count)}</Text>
							)}
							{action !== null && action !== "archive" && (
								<BulkChangePicker
									action={action}
									items={selectedItems}
									itemIds={selectedIds}
									onPicked={close}
								/>
							)}
						</Dialog.Body>
						{action === "archive" && (
							<Dialog.Footer>
								<Button
									variant="outline"
									disabled={archivePending}
									onClick={close}
								>
									{t.cancel}
								</Button>
								<Button
									loading={archivePending}
									onClick={() => void archiveSelected()}
								>
									<Archive />
									{t.archiveConfirm(count)}
								</Button>
							</Dialog.Footer>
						)}
						<Dialog.CloseTrigger asChild disabled={archivePending}>
							<CloseButton size="sm" />
						</Dialog.CloseTrigger>
					</Dialog.Content>
				</Dialog.Positioner>
			</Portal>
		</Dialog.Root>
	);
}
