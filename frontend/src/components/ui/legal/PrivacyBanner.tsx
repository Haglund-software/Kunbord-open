import { Box, Button, HStack, Portal, Text } from "@chakra-ui/react";
import { useAtomValue, useSetAtom } from "jotai";
import { translations } from "@/i18n/translations";
import { NO_ANALYTICS } from "@/lib/consent/privacyChoices";
import { LocaleAtom } from "@/utils/jotai/Locale";
import {
	PrivacyChoicesAtom,
	PrivacySettingsOpenAtom,
	useSavePrivacyChoices,
} from "@/utils/jotai/PrivacyChoices";

/**
 * Shown until the visitor declines or saves a choice in the dialog. There is
 * no accept button here.
 */
export function PrivacyBanner() {
	const locale = useAtomValue(LocaleAtom);
	const choices = useAtomValue(PrivacyChoicesAtom);
	const setSettingsOpen = useSetAtom(PrivacySettingsOpenAtom);
	const save = useSavePrivacyChoices();

	// `undefined` until storage is read, so the server render shows nothing.
	if (choices !== null) return null;

	const t = translations[locale].common.privacyChoices.banner;

	return (
		<Portal>
			<Box
				as="aside"
				role="region"
				aria-label={t.regionLabel}
				position="fixed"
				bottom="0"
				left="0"
				right="0"
				zIndex={100}
				bg="bg.subtle"
				borderTopWidth="1px"
				borderColor="border"
				py="3"
				px="4"
				shadow="md"
			>
				<HStack
					gap="4"
					flexWrap="wrap"
					justify="space-between"
					align="center"
					maxW="container.xl"
					mx="auto"
				>
					<Text fontSize="sm" color="fg" lineHeight="short" flex="1 1 20rem">
						{t.body}
					</Text>
					<HStack gap="2" flexShrink={0}>
						<Button
							size="sm"
							variant="outline"
							onClick={() => save(NO_ANALYTICS)}
						>
							{t.decline}
						</Button>
						<Button
							size="sm"
							variant="outline"
							onClick={() => setSettingsOpen(true)}
						>
							{t.configure}
						</Button>
					</HStack>
				</HStack>
			</Box>
		</Portal>
	);
}
