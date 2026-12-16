import { Button, CloseButton, Dialog, Portal, Text } from "@chakra-ui/react";
import type { Locale } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";

export function DeleteItemsDialog({
	open,
	locale,
	count,
	pending,
	onConfirm,
	onClose,
}: {
	open: boolean;
	locale: Locale;
	count: number;
	pending: boolean;
	onConfirm: () => void;
	onClose: () => void;
}) {
	const t = translations[locale].archive;

	return (
		<Dialog.Root
			role="alertdialog"
			open={open}
			onOpenChange={(details) => {
				if (!details.open && !pending) onClose();
			}}
			placement="center"
			size={{ base: "xs", sm: "sm" }}
		>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content>
						<Dialog.Header>
							<Dialog.Title>{t.deleteConfirmTitle}</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body>
							<Text color="fg.muted">{t.deleteConfirmBody(count)}</Text>
						</Dialog.Body>
						<Dialog.Footer>
							<Button variant="outline" disabled={pending} onClick={onClose}>
								{t.cancel}
							</Button>
							<Button colorPalette="red" loading={pending} onClick={onConfirm}>
								{t.deleteConfirmAction}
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
