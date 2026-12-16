import { Button, Dialog, Portal, Text } from "@chakra-ui/react";

export type ConfirmAttributeIntent = "upgrade" | "destructive" | "share";

export function ConfirmAttributeDialog({
	open,
	title,
	body,
	detail,
	confirmLabel,
	cancelLabel,
	intent,
	isPending,
	onConfirm,
	onClose,
}: {
	open: boolean;
	title: string;
	body: string;
	detail?: string;
	confirmLabel: string;
	cancelLabel: string;
	intent: ConfirmAttributeIntent;
	isPending: boolean;
	onConfirm: () => void;
	onClose: () => void;
}) {
	const isDestructive = intent === "destructive";
	const confirmPalette =
		intent === "upgrade" ? "green" : intent === "destructive" ? "red" : "blue";

	return (
		<Dialog.Root
			role={isDestructive ? "alertdialog" : "dialog"}
			lazyMount
			open={open}
			onOpenChange={(e) => {
				if (!e.open && !isPending) onClose();
			}}
		>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content maxW="440px">
						<Dialog.Header>
							<Dialog.Title>{title}</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body>
							<Text fontSize="sm" color="fg.muted" textWrap="pretty">
								{body}
							</Text>
							{detail ? (
								<Text fontSize="sm" color="fg.muted" textWrap="pretty" mt={2}>
									{detail}
								</Text>
							) : null}
						</Dialog.Body>
						<Dialog.Footer gap="2">
							<Button variant="outline" onClick={onClose} disabled={isPending}>
								{cancelLabel}
							</Button>
							<Button
								colorPalette={confirmPalette}
								loading={isPending}
								onClick={onConfirm}
							>
								{confirmLabel}
							</Button>
						</Dialog.Footer>
					</Dialog.Content>
				</Dialog.Positioner>
			</Portal>
		</Dialog.Root>
	);
}
