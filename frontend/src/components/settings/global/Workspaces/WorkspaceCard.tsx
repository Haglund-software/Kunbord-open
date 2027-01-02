import { Card, chakra, Heading, HStack, Icon } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { ChevronRight } from "lucide-react";
import { useEffect, useRef } from "react";
import {
	WorkspaceBadges,
	WorkspaceCounts,
} from "@/components/settings/global/Workspaces/WorkspaceFacts";
import { WorkspaceIconTile } from "@/components/ui/workspace/WorkspaceIconTile";
import { translations } from "@/i18n/translations";
import type { Workspace } from "@/lib/types/workspace";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { useWorkspaceAttributeManagementAccess } from "@/utils/hooks/useWorkspaceAttributeManagementAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** The name is the button, stretched over the whole card, so the card's other text isn't part of its label. */
function OpenButton({
	name,
	focusOnMount,
	onOpen,
}: {
	name: string;
	focusOnMount: boolean;
	onOpen: () => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspace.manager;
	const ref = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		if (focusOnMount) ref.current?.focus();
	}, [focusOnMount]);

	return (
		<chakra.button
			ref={ref}
			type="button"
			aria-label={t.editCardLabel(name)}
			onClick={onOpen}
			textAlign="start"
			cursor="pointer"
			outline="none"
			_after={{ content: '""', position: "absolute", inset: "0" }}
		>
			{name}
		</chakra.button>
	);
}

/** Opens the workspace's page. Only its owner can change anything there, so for others it is not clickable. */
export function WorkspaceCard({
	workspace,
	itemCount,
	focusOnMount,
	onOpen,
}: {
	workspace: Workspace;
	itemCount: number | null | undefined;
	focusOnMount: boolean;
	onOpen: () => void;
}) {
	const { readOnly } = useWorkspaceAttributeManagementAccess(workspace);
	const isActive = useAtomValue(SelectedWorkspaceIdAtom) === workspace.id;

	return (
		<Card.Root
			as="article"
			position="relative"
			size="sm"
			color="fg"
			borderColor={isActive ? "border.info" : "border"}
			transition="background 0.15s ease"
			_hover={readOnly ? undefined : { bg: "bg.subtle" }}
			css={{
				"&:has(button:focus-visible)": {
					outline: "2px solid",
					outlineColor: "blue.focusRing",
					outlineOffset: "2px",
				},
			}}
		>
			<Card.Body gap="4">
				<HStack gap="3">
					<WorkspaceIconTile workspace={workspace} />
					<Heading
						as="h4"
						size="md"
						flex="1"
						minW={0}
						overflowWrap="anywhere"
						lineHeight="short"
					>
						{readOnly ? (
							workspace.name
						) : (
							<OpenButton
								name={workspace.name}
								focusOnMount={focusOnMount}
								onOpen={onOpen}
							/>
						)}
					</Heading>
					{readOnly ? null : (
						<Icon size="md" color="fg.muted" flexShrink={0}>
							<ChevronRight />
						</Icon>
					)}
				</HStack>
				<WorkspaceBadges workspace={workspace} />
				<HStack mt="auto">
					<WorkspaceCounts
						boardCount={workspace.boardCount}
						itemCount={itemCount}
					/>
				</HStack>
			</Card.Body>
		</Card.Root>
	);
}
