import { Button, EmptyState, VStack } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Users } from "lucide-react";
import { SettingsWorkspacePage } from "@/components/settings/SettingsWorkspacePage";
import {
	requestSettingsTab,
	SETTINGS_TABS,
} from "@/components/settings/settingsNavConfig";
import type { SettingsTabId } from "@/components/settings/settingsTabIds";
import type { ISettingsLayout } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";

type SharedWorkspaceFeatureKey = Extract<
	keyof ISettingsLayout,
	"members" | "activityLog"
>;

export function SharedWorkspaceRequiredCta({
	title,
	description,
	featureKey,
	upgradeTab = "workspace",
}: {
	title: string;
	description: string;
	featureKey: SharedWorkspaceFeatureKey;
	upgradeTab?: SettingsTabId;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.sharedWorkspaceRequired;
	const layout = translations[locale].settings.layout;
	const featureLabel = layout[featureKey];
	const tabLabel = layout[SETTINGS_TABS[upgradeTab].label];

	return (
		<SettingsWorkspacePage title={title} description={description}>
			<EmptyState.Root justifyContent="center" alignItems="center" w="full">
				<EmptyState.Content>
					<EmptyState.Indicator>
						<Users />
					</EmptyState.Indicator>
					<VStack textAlign="center" gap="1">
						<EmptyState.Title>{t.message(featureLabel)}</EmptyState.Title>
						<EmptyState.Description>{t.upgradeHint}</EmptyState.Description>
					</VStack>
					<Button
						variant="outline"
						onClick={() => requestSettingsTab(upgradeTab)}
					>
						{t.openTab(tabLabel)}
					</Button>
				</EmptyState.Content>
			</EmptyState.Root>
		</SettingsWorkspacePage>
	);
}
