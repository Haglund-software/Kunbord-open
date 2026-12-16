import { VStack } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { SettingsWorkspacePage } from "@/components/settings/SettingsWorkspacePage";
import { SharedWorkspaceRequiredCta } from "@/components/settings/SharedWorkspaceRequiredCta";
import { WorkspaceAccessSection } from "@/components/settings/workspace-specific/workspace-access/WorkspaceAccessTab";
import { WorkspaceInvitesSection } from "@/components/settings/workspace-specific/workspace-invites/WorkspaceInvitesTab";
import { translations } from "@/i18n/translations";
import { useSelectedWorkspace } from "@/lib/workspace/selectedWorkspace";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** Who is in the selected workspace and how more people get in. */
export function MembersSettingsTab() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.members;
	const selectedWorkspace = useSelectedWorkspace();

	if (selectedWorkspace?.publicity === "private") {
		return (
			<SharedWorkspaceRequiredCta
				title={t.title}
				description={t.description}
				featureKey="members"
			/>
		);
	}

	return (
		<SettingsWorkspacePage title={t.title} description={t.description}>
			<VStack align="stretch" gap="4">
				<WorkspaceInvitesSection />
				<WorkspaceAccessSection />
			</VStack>
		</SettingsWorkspacePage>
	);
}
