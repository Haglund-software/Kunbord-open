import {
	Button,
	CloseButton,
	Dialog,
	HStack,
	Portal,
	Text,
} from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { openSettingsMenu } from "@/components/settings/SettingsMenuOverlayViewport";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";

/**
 * Shown instead of drafting items with AI when the user has no tokens left in the workspace: their limit there, or
 * the owner's monthly tokens, is used up. `message` says which, with the reset date.
 */
export function AiOutOfTokensDialog({
	open,
	message,
	onClose,
}: {
	open: boolean;
	message: string;
	onClose: () => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;

	return (
		<Dialog.Root
			open={open}
			onOpenChange={(details) => {
				if (!details.open) onClose();
			}}
			role="alertdialog"
			placement="center"
			size="sm"
		>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content>
						<Dialog.Header>
							<Dialog.Title>{t.outOfTokensTitle}</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body>
							<Text fontSize="sm">{message}</Text>
						</Dialog.Body>
						<Dialog.Footer>
							<HStack gap="2">
								<Button
									variant="outline"
									onClick={() => {
										onClose();
										void openSettingsMenu("workspace-ai-usage");
									}}
								>
									{t.outOfTokensViewUsage}
								</Button>
								<Dialog.ActionTrigger asChild>
									<Button>{t.outOfTokensClose}</Button>
								</Dialog.ActionTrigger>
							</HStack>
						</Dialog.Footer>
						<Dialog.CloseTrigger asChild>
							<CloseButton size="sm" />
						</Dialog.CloseTrigger>
					</Dialog.Content>
				</Dialog.Positioner>
			</Portal>
		</Dialog.Root>
	);
}
