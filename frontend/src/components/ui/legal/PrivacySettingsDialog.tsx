import {
	Button,
	CloseButton,
	Dialog,
	Portal,
	Stack,
	Text,
} from "@chakra-ui/react";
import { useAtom, useAtomValue } from "jotai";
import { useState } from "react";
import { translations } from "@/i18n/translations";
import type { AnalyticsOptions } from "@/lib/consent/privacyChoices";
import {
	ALL_ANALYTICS,
	NO_ANALYTICS,
	normalizeAnalyticsOptions,
} from "@/lib/consent/privacyChoices";
import { LocaleAtom } from "@/utils/jotai/Locale";
import {
	PrivacyChoicesAtom,
	PrivacySettingsOpenAtom,
	useSavePrivacyChoices,
} from "@/utils/jotai/PrivacyChoices";
import { PrivacyOptionRows } from "./PrivacyOptionRows";

/**
 * Mounted inside the open dialog, so each opening starts from the saved
 * choice.
 */
function PrivacySettingsForm({ onDone }: { onDone: () => void }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.privacyChoices.dialog;
	const saved = useAtomValue(PrivacyChoicesAtom);
	const save = useSavePrivacyChoices();
	const [draft, setDraft] = useState<AnalyticsOptions>(() =>
		saved ? normalizeAnalyticsOptions(saved) : NO_ANALYTICS,
	);

	const finish = (options: AnalyticsOptions) => {
		save(options);
		onDone();
	};

	return (
		<>
			<Dialog.Header>
				<Dialog.Title>{t.title}</Dialog.Title>
			</Dialog.Header>
			<Dialog.Body>
				<Stack gap="4">
					<Text fontSize="sm" color="fg.muted">
						{t.intro}
					</Text>
					<PrivacyOptionRows
						idPrefix="privacy-dialog"
						value={draft}
						onChange={setDraft}
					/>
					<Text fontSize="xs" color="fg.muted">
						{t.storageNote}
					</Text>
				</Stack>
			</Dialog.Body>
			<Dialog.Footer flexWrap="wrap" gap="2">
				<Button variant="outline" onClick={() => finish(NO_ANALYTICS)}>
					{t.declineAll}
				</Button>
				<Button variant="outline" onClick={() => finish(ALL_ANALYTICS)}>
					{t.allowAll}
				</Button>
				<Button variant="solid" onClick={() => finish(draft)}>
					{t.saveChoices}
				</Button>
			</Dialog.Footer>
			<Dialog.CloseTrigger asChild>
				<CloseButton size="sm" />
			</Dialog.CloseTrigger>
		</>
	);
}

/**
 * Opened from the banner's Configure button and from links to `#privacy-settings`. Closing
 * without saving records nothing.
 */
export function PrivacySettingsDialog() {
	const [open, setOpen] = useAtom(PrivacySettingsOpenAtom);

	return (
		<Dialog.Root
			open={open}
			onOpenChange={(details) => setOpen(details.open)}
			placement="center"
			size={{ base: "full", md: "lg" }}
			scrollBehavior="inside"
			lazyMount
			unmountOnExit
		>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content>
						<PrivacySettingsForm onDone={() => setOpen(false)} />
					</Dialog.Content>
				</Dialog.Positioner>
			</Portal>
		</Dialog.Root>
	);
}
