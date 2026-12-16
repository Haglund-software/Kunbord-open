import { Text } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { translations } from "@/i18n/translations";
import { useSelectedWorkspace } from "@/lib/workspace/selectedWorkspace";
import { workspaceSettingsQuery } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

/**
 * Tells every member that their activity is logged (GDPR transparency).
 * Renders nothing while logging is off or the workspace is private. Every
 * member can read the retention setting.
 */
export function ActivityLoggedNotice() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.activityLog;
	const workspace = useSelectedWorkspace();
	const isShared = workspace?.publicity === "shared";
	const settings = useQuery(workspaceSettingsQuery(workspace?.id, isShared));
	const days = settings.data?.logRetentionDays ?? 0;

	if (!isShared || days === 0) return null;

	return (
		<Text color="fg.muted" fontSize="sm">
			{t.loggedNotice(days)}
		</Text>
	);
}
