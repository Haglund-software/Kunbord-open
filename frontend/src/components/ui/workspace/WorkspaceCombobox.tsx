import {
	Box,
	Button,
	HStack,
	Icon,
	Menu,
	Portal,
	Skeleton,
	Text,
} from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtom, useAtomValue } from "jotai";
import { Check, ChevronDown } from "lucide-react";
import { WorkspaceIconTile } from "@/components/ui/workspace/WorkspaceIconTile";
import { WorkspaceStatusBadges } from "@/components/ui/workspace/WorkspaceStatusBadges";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import type { Workspace } from "@/lib/types/workspace";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { userWorkspacesQuery } from "@/queries";
import { useWorkspaceStatusAriaLabel } from "@/utils/hooks/useWorkspaceStatusAriaLabel";
import { LocaleAtom } from "@/utils/jotai/Locale";

const MENU_CONTENT_MAX_W = "min(20rem, calc(100dvw - 2rem))";

function WorkspaceMenuItem({
	workspace,
	isCurrent,
}: {
	workspace: Workspace;
	isCurrent: boolean;
}) {
	return (
		<Menu.Item key={workspace.id} value={workspace.id} alignItems="flex-start">
			<Box w="3.5" flexShrink={0} display="flex" alignItems="center" pt="0.5">
				{isCurrent && <Check size={13} />}
			</Box>
			<WorkspaceIconTile workspace={workspace} size="xs" />
			<Text
				fontSize="sm"
				flex="1"
				minW={0}
				fontWeight={isCurrent ? "medium" : "normal"}
				lineClamp={2}
				whiteSpace="normal"
				wordBreak="break-word"
				title={workspace.name}
			>
				{workspace.name}
			</Text>
			<WorkspaceStatusBadges workspace={workspace} />
		</Menu.Item>
	);
}

function WorkspaceMenuItems({
	workspaces,
	current,
}: {
	workspaces: Array<Workspace>;
	current: Workspace;
}) {
	return workspaces.map((w) => (
		<WorkspaceMenuItem
			key={w.id}
			isCurrent={current.id === w.id}
			workspace={w}
		/>
	));
}

function WorkspaceMenuContent({
	workspaces,
	current,
}: {
	workspaces: Array<Workspace>;
	current: Workspace;
}) {
	return (
		<Portal>
			<Menu.Positioner>
				<Menu.Content minW={0} maxW={MENU_CONTENT_MAX_W} w="full">
					<WorkspaceMenuItems workspaces={workspaces} current={current} />
				</Menu.Content>
			</Menu.Positioner>
		</Portal>
	);
}

export function WorkspaceCombobox({ isMobile }: { isMobile: boolean }) {
	const { isSignedIn } = useAuth();
	const [selectedId, setSelectedId] = useAtom(SelectedWorkspaceIdAtom);
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.nav;

	const { data: workspaces, isPending } = useQuery(
		userWorkspacesQuery(isSignedIn === true),
	);

	const current =
		workspaces?.find((w) => w.id === selectedId) ?? workspaces?.[0];
	const effective = workspaces?.length === 1 ? workspaces[0] : current;

	const workspaceAriaLabel = useWorkspaceStatusAriaLabel(effective, {
		namePrefix: effective ? `${t.workspace}: ${effective.name}` : undefined,
	});

	if (isPending) {
		return <Skeleton h="5" w="20" rounded="sm" />;
	}
	if (!workspaces?.length || !effective) return null;

	const nameLineClamp = 2;
	const nameFlex = "0 1 auto";

	if (workspaces.length === 1) {
		return (
			<HStack
				justify={isMobile ? "flex-start" : "flex-end"}
				gap="1.5"
				minW={0}
				ms={isMobile ? "1" : "2"}
				maxW={isMobile ? "full" : "48"}
				w={isMobile ? "auto" : "full"}
			>
				<WorkspaceIconTile workspace={effective} size="xs" />
				<Text
					fontSize={isMobile ? "xs" : "small"}
					fontWeight="600"
					color="fg/90"
					lineClamp={nameLineClamp}
					whiteSpace="nowrap"
					overflow="hidden"
					truncate
					flex={nameFlex}
					minW={0}
					title={effective.name}
				>
					{effective.name}
				</Text>
				<WorkspaceStatusBadges workspace={effective} liveStatus={isMobile} />
			</HStack>
		);
	}

	return (
		<Menu.Root
			lazyMount
			positioning={isMobile ? { placement: "bottom-start" } : undefined}
			onSelect={(details) => {
				const w = workspaces.find((ws) => ws.id === details.value);
				if (w) setSelectedId(w.id);
			}}
		>
			<Menu.Context>
				{(api) => (
					<>
						<Menu.Trigger asChild>
							<Button
								variant="ghost"
								size="xs"
								color="fg.muted"
								gap="1"
								px="2"
								h="auto"
								minW={0}
								maxW={isMobile ? "full" : "72"}
								alignItems="center"
								justifyContent={isMobile ? "start" : "end"}
								w={isMobile ? "auto" : "full"}
								minH={isMobile ? "9" : "10"}
								py={isMobile ? "0.5" : undefined}
								fontSize="xs"
								fontWeight="500"
								whiteSpace="normal"
								aria-label={workspaceAriaLabel}
								_hover={{ color: "fg", bg: "bg.muted" }}
								_focus={{ boxShadow: "none", outline: "none" }}
								_focusVisible={{
									outline: "2px solid",
									outlineColor: "border.inverted",
									outlineOffset: "2px",
								}}
								css={{ WebkitTapHighlightColor: "transparent" }}
							>
								<WorkspaceIconTile workspace={effective} size="xs" />
								<Text
									alignSelf="center"
									truncate
									overflow="hidden"
									fontSize={isMobile ? "xs" : "small"}
									fontWeight="600"
									color="fg/90"
									lineClamp={nameLineClamp}
									whiteSpace="nowrap"
									flex={nameFlex}
									minW={0}
									textAlign="start"
									title={effective.name}
								>
									{effective.name}
								</Text>
								<WorkspaceStatusBadges
									workspace={effective}
									liveStatus={isMobile}
								/>
								<Box
									flexShrink={0}
									color="fg/90"
									alignSelf={isMobile ? "center" : undefined}
								>
									<Icon
										size="sm"
										display="inline-flex"
										flexShrink={0}
										color="fg/90"
										transition="transform 0.1s ease"
										transform={api.open ? "rotate(0deg)" : "rotate(-180deg)"}
									>
										<ChevronDown />
									</Icon>
								</Box>
							</Button>
						</Menu.Trigger>
						<WorkspaceMenuContent workspaces={workspaces} current={effective} />
					</>
				)}
			</Menu.Context>
		</Menu.Root>
	);
}
