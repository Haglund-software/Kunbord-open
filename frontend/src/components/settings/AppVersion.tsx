import { Button, Stack, Tag, Text } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Tag as TagIcon } from "lucide-react";
import { APP_VERSION } from "@/config/version";
import { translations } from "@/i18n/translations";
import { updatedVersionAtom } from "@/utils/jotai/AuthConfig";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { SITE_NAME } from "@/utils/siteSeo";

/** The release this tab runs and, after an update, a button to load the new one. */
export function AppVersion() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.appUpdate;
	const updatedVersion = useAtomValue(updatedVersionAtom);

	return (
		<Stack gap="2" px="3" align="start" fontSize="xs" color="fg.muted">
			<Tag.Root variant="outline">
				<Tag.StartElement>
					<TagIcon />
				</Tag.StartElement>
				<Tag.Label>
					{SITE_NAME} {APP_VERSION}
				</Tag.Label>
			</Tag.Root>
			{updatedVersion ? (
				<>
					<Text>{t.description(updatedVersion)}</Text>
					<Button
						size="xs"
						variant="outline"
						onClick={() => window.location.reload()}
					>
						{t.reload}
					</Button>
				</>
			) : null}
		</Stack>
	);
}
