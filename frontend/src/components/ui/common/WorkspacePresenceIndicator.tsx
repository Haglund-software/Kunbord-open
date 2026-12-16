import { HStack, Icon, Text } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Users } from "lucide-react";
import { translations } from "@/i18n/translations";
import { useWorkspacePresenceCount } from "@/lib/hooks/useWorkspacePresenceCount";
import { useSelectedWorkspace } from "@/lib/workspace/selectedWorkspace";
import { LocaleAtom } from "@/utils/jotai/Locale";

type WorkspacePresenceIndicatorProps = {
	compact?: boolean;
};

export function WorkspacePresenceIndicator({
	compact = false,
}: WorkspacePresenceIndicatorProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.nav;
	const workspace = useSelectedWorkspace();
	const workspaceId = workspace?.id ?? null;
	const count = useWorkspacePresenceCount(workspaceId);

	if (count === null) return null;

	const ariaLabel = t.presenceOnlineAria.replace("{{count}}", String(count));

	const isShared = workspace?.publicity === "shared";

	if (!isShared) return null;

	if (compact) {
		return (
			<HStack
				gap="0"
				border="solid"
				borderWidth="1px"
				borderColor="border.muted"
				rounded="md"
				color="fg.muted"
				aria-label={ariaLabel}
				title={ariaLabel}
				flexShrink={0}
			>
				<Icon
					colorPalette={"cyan"}
					color="cyan.500"
					size="sm"
					display="inline-flex"
				>
					<Users />
				</Icon>
				<Text fontSize="sm" fontWeight="semibold" ms="1" lineHeight="1">
					{count}
				</Text>
			</HStack>
		);
	}

	return (
		<HStack
			gap="1.5"
			color="fg.muted"
			aria-label={ariaLabel}
			title={ariaLabel}
			flexShrink={0}
		>
			<Text fontSize="sm" fontWeight="medium">
				{t.presenceOnline.replace("{{count}}", String(count))}
			</Text>
			<Icon size="sm" display="inline-flex">
				<Users />
			</Icon>
		</HStack>
	);
}
