import { Heading, HStack, Separator, Text, VStack } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { CategoryManager } from "@/components/settings/CategoryManager";
import { DefaultError } from "@/components/ui/common/DefaultError";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import { useSelectedWorkspace } from "@/lib/workspace/selectedWorkspace";
import { userWorkspacesQuery, workspaceSettingsQuery } from "@/queries";
import { useWorkspaceBoardManagementAccess } from "@/utils/hooks/useWorkspaceBoardManagementAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";

export function CategoriesSettingsTab() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.categories;
	const selectedWorkspace = useSelectedWorkspace();
	const { readOnly } = useWorkspaceBoardManagementAccess(
		selectedWorkspace ?? undefined,
	);

	const { isPending: workspacePending, isError: workspaceError } = useQuery(
		userWorkspacesQuery(true),
	);

	const {
		data: settingsData,
		isPending: settingsPending,
		isError: settingsError,
	} = useQuery(workspaceSettingsQuery(selectedWorkspace?.id, true));

	if (workspacePending || settingsPending) {
		return <SimpleLoader text={t.loading} />;
	}

	if (workspaceError || settingsError) return <DefaultError />;

	return (
		<>
			<VStack align="start" gap="1" mb="2">
				<HStack gap="2.5" align="baseline" flexWrap="wrap">
					<Heading size="xl" fontWeight="semibold" letterSpacing="tight">
						{t.pageTitle}
					</Heading>
				</HStack>
				<Text color="fg.muted" fontSize="sm">
					{t.pageDesc}
				</Text>
			</VStack>
			<Separator mt="4" />
			<CategoryManager settings={settingsData} readOnly={readOnly} />
		</>
	);
}
