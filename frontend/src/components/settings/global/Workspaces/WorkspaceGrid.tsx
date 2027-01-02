import { Badge, Box, Flex, Grid, Heading, Text } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { useEffect, useRef } from "react";
import { NewWorkspaceDialog } from "@/components/settings/global/Workspaces/NewWorkspaceDialog";
import { WorkspaceCard } from "@/components/settings/global/Workspaces/WorkspaceCard";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import type { Workspace } from "@/lib/types/workspace";
import { isWorkspaceAccountOwner } from "@/lib/workspaceAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** Where the keyboard focus goes when a workspace's page closes: its card, or the heading once it is deleted. */
export type GridFocus = { cardId: string } | "heading" | null;

export function WorkspaceGrid({
	workspaces,
	itemCountOf,
	focusOnMount,
	onOpen,
}: {
	workspaces: Array<Workspace>;
	itemCountOf: (workspaceId: string) => number | null | undefined;
	focusOnMount: GridFocus;
	onOpen: (workspaceId: string) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspace.manager;
	const headingRef = useRef<HTMLHeadingElement>(null);
	const ownedCount = workspaces.filter(isWorkspaceAccountOwner).length;
	const { session } = useAuth();
	// Unknown while the session loads, and the server checks it anyway.
	const canCreate = session?.canCreateWorkspaces !== false;

	const focusHeading = focusOnMount === "heading";
	useEffect(() => {
		if (focusHeading) headingRef.current?.focus();
	}, [focusHeading]);

	return (
		<Box>
			<Flex gap="2" my="2" justify="space-between" align="center">
				<Heading
					ref={headingRef}
					as="h3"
					tabIndex={-1}
					outline="none"
					size={{ base: "sm", md: "md" }}
				>
					{t.heading}{" "}
					<Badge
						variant="subtle"
						colorPalette="gray"
						size={{ base: "xs", md: "sm" }}
						fontWeight="medium"
					>
						{workspaces.length}
					</Badge>
				</Heading>
				<NewWorkspaceDialog canCreate={canCreate} />
			</Flex>
			{/* Not a tooltip: a disabled button opens none on touch or from the keyboard. */}
			{canCreate ? null : (
				<Text color="fg.muted" fontSize="sm" mb="3">
					{t.createNotAllowed}
				</Text>
			)}
			<Grid
				templateColumns="repeat(auto-fill, minmax(min(100%, 18rem), 1fr))"
				gap="3"
			>
				{workspaces.map((workspace) => (
					<WorkspaceCard
						key={workspace.id}
						workspace={workspace}
						itemCount={itemCountOf(workspace.id)}
						focusOnMount={
							typeof focusOnMount === "object" &&
							focusOnMount?.cardId === workspace.id
						}
						onOpen={() => onOpen(workspace.id)}
					/>
				))}
			</Grid>
			{ownedCount < workspaces.length ? (
				<Text color="fg.muted" fontSize="sm" mt="3">
					{t.ownedByOthersHint}
				</Text>
			) : null}
		</Box>
	);
}
