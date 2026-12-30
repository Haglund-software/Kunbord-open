import { Button, CloseButton, Dialog, Portal, Text } from "@chakra-ui/react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { Archive } from "lucide-react";
import { useEffect, useState } from "react";
import { translations } from "@/i18n/translations";
import { useBoardActions } from "@/lib/hooks/useBoardActions";
import {
	useMultiselectMode,
	useSelectedItemIds,
} from "@/utils/hooks/useMultiselectMode";
import { LocaleAtom } from "@/utils/jotai/Locale";
import {
	archiveSelectedOpenAtom,
	multiselectHostReadyAtom,
} from "@/utils/jotai/Multiselect";

/**
 * Confirms archiving the selected items, for the mobile dock and the desktop
 * toolbar. Mount on the board: while it is, the dock offers the bulk actions.
 */
export function ArchiveSelectedDialog() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.multiselect;
	const [open, setOpen] = useAtom(archiveSelectedOpenAtom);
	const setHostReady = useSetAtom(multiselectHostReadyAtom);
	const selectedIds = useSelectedItemIds();
	const count = selectedIds.size;
	const { archiveItems } = useBoardActions();
	const { isActive } = useMultiselectMode();
	const [pending, setPending] = useState(false);

	useEffect(() => {
		setHostReady(true);
		return () => {
			setHostReady(false);
			setOpen(false);
		};
	}, [setHostReady, setOpen]);

	useEffect(() => {
		if (!isActive) setOpen(false);
	}, [isActive, setOpen]);

	const archiveSelected = async () => {
		setPending(true);
		try {
			await archiveItems(selectedIds);
		} finally {
			setPending(false);
			setOpen(false);
		}
	};

	return (
		<Dialog.Root
			open={open && count > 0}
			onOpenChange={(e) => {
				if (!e.open && !pending) setOpen(false);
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
							<Dialog.Title>{t.archiveTitle}</Dialog.Title>
							<Text fontSize="sm" color="fg.muted">
								{t.itemSelected(count)}
							</Text>
						</Dialog.Header>
						<Dialog.Body pb="6">
							<Text color="fg.muted">{t.archiveBody(count)}</Text>
						</Dialog.Body>
						<Dialog.Footer>
							<Button
								variant="outline"
								disabled={pending}
								onClick={() => setOpen(false)}
							>
								{t.cancel}
							</Button>
							<Button loading={pending} onClick={() => void archiveSelected()}>
								<Archive />
								{t.archiveConfirm(count)}
							</Button>
						</Dialog.Footer>
						<Dialog.CloseTrigger asChild disabled={pending}>
							<CloseButton size="sm" />
						</Dialog.CloseTrigger>
					</Dialog.Content>
				</Dialog.Positioner>
			</Portal>
		</Dialog.Root>
	);
}
