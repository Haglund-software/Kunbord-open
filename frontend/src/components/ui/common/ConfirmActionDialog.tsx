import { Button, CloseButton, Dialog, Portal, Text } from "@chakra-ui/react";

/** A confirm step for destructive actions, such as removing or leaving. */
export function ConfirmActionDialog({
	open,
	title,
	body,
	confirmLabel,
	cancelLabel,
	pending,
	onConfirm,
	onClose,
}: {
	open: boolean;
	title: string;
	body: string;
	confirmLabel: string;
	cancelLabel: string;
	pending: boolean;
	onConfirm: () => void;
	onClose: () => void;
}) {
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
							<Dialog.Title>{title}</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body>
							<Text color="fg.muted">{body}</Text>
						</Dialog.Body>
						<Dialog.Footer>
							<Button variant="outline" disabled={pending} onClick={onClose}>
								{cancelLabel}
							</Button>
							<Button colorPalette="red" loading={pending} onClick={onConfirm}>
								{confirmLabel}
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
