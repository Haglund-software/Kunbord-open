import { Badge, HStack, Span, Text } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Check } from "lucide-react";
import { WorkspaceStatusBadges } from "@/components/ui/workspace/WorkspaceStatusBadges";
import { translations } from "@/i18n/translations";
import type { Workspace } from "@/lib/types/workspace";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** Whether it is the active workspace, who can see it, and what the viewer may do there. */
export function WorkspaceBadges({ workspace }: { workspace: Workspace }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspace.manager;
	const isActive = useAtomValue(SelectedWorkspaceIdAtom) === workspace.id;

	return (
		<HStack gap="2" wrap="wrap">
			{isActive && (
				<Badge variant="subtle" colorPalette="green" size="sm">
					<Check />
					{t.activeBadge}
				</Badge>
			)}
			<WorkspaceStatusBadges workspace={workspace} size="sm" showLabel />
		</HStack>
	);
}

function Count({ value, label }: { value: string; label: string }) {
	return (
		<Text>
			<Span fontWeight="semibold" color="fg">
				{value}
			</Span>{" "}
			{label}
		</Text>
	);
}

/** `itemCount` is undefined while it loads and null when it can't be loaded. */
export function WorkspaceCounts({
	boardCount,
	itemCount,
}: {
	boardCount: number;
	itemCount: number | null | undefined;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspace.manager.counts;

	return (
		<HStack
			gap="4"
			fontSize="sm"
			color="fg.muted"
			fontVariantNumeric="tabular-nums"
		>
			<Count value={`${boardCount}`} label={t.boards(boardCount)} />
			<Count
				value={itemCount === undefined ? "…" : `${itemCount ?? "—"}`}
				label={t.items(itemCount ?? null)}
			/>
		</HStack>
	);
}
