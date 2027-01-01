import { Heading, Separator, Text, VStack } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useEffect, useState } from "react";
import { WorkspaceEditPage } from "@/components/settings/global/Workspaces/WorkspaceEditPage";
import {
	type GridFocus,
	WorkspaceGrid,
} from "@/components/settings/global/Workspaces/WorkspaceGrid";
import { DefaultError } from "@/components/ui/common/DefaultError";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import type { Workspace } from "@/lib/types/workspace";
import { isWorkspaceAccountOwner } from "@/lib/workspaceAccess";
import { userWorkspacesQuery, workspaceItemCountsQuery } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { OpenWorkspacePageAtom } from "@/utils/jotai/OpenWorkspacePage";
import { leavePageAtom } from "@/utils/jotai/UnsavedChanges";

/** Gives a workspace's item count: undefined while it loads, null when it can't be loaded. */
function useItemCounts(workspaces: Array<Workspace>) {
	const { data, isFetching, refetch } = useQuery(workspaceItemCountsQuery());

	// Workspaces that came after the count, such as one that was just shared with you. Counts again once for them,
	// and not in a loop when the server leaves one out.
	const uncounted = data
		? workspaces
				.map((workspace) => workspace.id)
				.filter((id) => !data.some((count) => count.workspaceId === id))
				.join()
		: "";
	useEffect(() => {
		if (uncounted) void refetch();
	}, [uncounted, refetch]);

	return (workspaceId: string) =>
		data?.find((count) => count.workspaceId === workspaceId)?.itemCount ??
		(isFetching ? undefined : null);
}

/** All the workspaces, or the page of the one that is open. */
function Workspaces({ workspaces }: { workspaces: Array<Workspace> }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspace;
	const [openId, setOpenId] = useAtom(OpenWorkspacePageAtom);
	const [gridFocus, setGridFocus] = useState<GridFocus>(null);
	const itemCountOf = useItemCounts(workspaces);
	const leavePage = useSetAtom(leavePageAtom);

	// The next visit starts at the grid again.
	useEffect(() => () => setOpenId(null), [setOpenId]);

	const owned = workspaces.filter(isWorkspaceAccountOwner);
	// Gone when it was deleted elsewhere, or when someone else became its owner.
	const open = owned.find((workspace) => workspace.id === openId);
	const isGone = openId !== null && !open;
	useEffect(() => {
		if (isGone) setOpenId(null);
	}, [isGone, setOpenId]);

	if (open) {
		const close = (focus: GridFocus) => {
			setGridFocus(focus);
			setOpenId(null);
		};
		return (
			<WorkspaceEditPage
				key={open.id}
				workspace={open}
				itemCount={itemCountOf(open.id)}
				isOnlyWorkspace={owned.length === 1}
				onBack={() => leavePage(() => close({ cardId: open.id }))}
				onDeleted={() => close("heading")}
			/>
		);
	}

	return (
		<>
			<VStack align="start" gap="1" mb="2">
				<Heading
					size={{ base: "lg", md: "xl" }}
					fontWeight="semibold"
					letterSpacing="tight"
				>
					{t.pageTitle}
				</Heading>
				<Text color="fg.muted" fontSize="sm">
					{t.pageDesc}
				</Text>
			</VStack>
			<Separator mt="4" />
			<WorkspaceGrid
				workspaces={workspaces}
				itemCountOf={itemCountOf}
				focusOnMount={gridFocus}
				onOpen={(workspaceId) => {
					setGridFocus(null);
					setOpenId(workspaceId);
				}}
			/>
		</>
	);
}

export function WorkspaceSettingsTab() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspace;

	const { data: workspaceData, isPending: workspacePending } = useQuery(
		userWorkspacesQuery(true),
	);

	if (workspacePending) {
		return <SimpleLoader text={t.loading} />;
	}

	// Not when only a refresh failed: that would close a page with unsaved changes.
	if (!workspaceData) return <DefaultError />;

	return <Workspaces workspaces={workspaceData} />;
}
