import { Heading, HStack, Separator, Text, VStack } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { DefaultError } from "@/components/ui/common/DefaultError";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { WorkspaceManager } from "@/components/ui/workspace/WorkspaceManager";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import { DEFAULT_USER_PREFERENCES } from "@/lib/types/userPreferences";
import { userPreferencesQuery, userWorkspacesQuery } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

export function WorkspaceSettingsTab() {
	const { userId } = useAuth();
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspace;

	const {
		data: workspaceData,
		isPending: workspacePending,
		isError: workspaceError,
	} = useQuery(userWorkspacesQuery(true));

	const { data: userPreferences } = useQuery(
		userPreferencesQuery(userId, true),
	);
	const showItemCount =
		userPreferences?.showItemCount ?? DEFAULT_USER_PREFERENCES.showItemCount;

	if (workspacePending) {
		return <SimpleLoader text={t.loading} />;
	}

	if (workspaceError) return <DefaultError />;

	return (
		<>
			<VStack align="start" gap="1" mb="2">
				<HStack gap="2.5" align="baseline" flexWrap="wrap">
					<Heading
						size={{ base: "lg", md: "xl" }}
						fontWeight="semibold"
						letterSpacing="tight"
					>
						{t.pageTitle}
					</Heading>
				</HStack>
				<Text color="fg.muted" fontSize="sm">
					{t.pageDesc}
				</Text>
			</VStack>
			<Separator mt="4" />
			<WorkspaceManager
				workspaces={workspaceData}
				showItemCount={showItemCount}
			/>
		</>
	);
}
