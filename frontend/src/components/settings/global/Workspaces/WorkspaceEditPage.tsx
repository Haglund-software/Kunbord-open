import {
	Box,
	Button,
	Flex,
	Heading,
	HStack,
	Text,
	VStack,
} from "@chakra-ui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { setWorkspaceAppearance } from "@/api";
import { DeleteWorkspaceDialog } from "@/components/settings/global/Workspaces/DeleteWorkspaceDialog";
import {
	WorkspaceBadges,
	WorkspaceCounts,
} from "@/components/settings/global/Workspaces/WorkspaceFacts";
import { WorkspaceNameForm } from "@/components/settings/global/Workspaces/WorkspaceNameForm";
import { toaster } from "@/components/ui/common/toaster";
import { WorkspaceAppearancePicker } from "@/components/ui/workspace/WorkspaceAppearancePicker";
import { WorkspaceIconTile } from "@/components/ui/workspace/WorkspaceIconTile";
import { WorkspacePublicityRow } from "@/components/ui/workspace/WorkspacePublicityRow";
import { translations } from "@/i18n/translations";
import type { Workspace, WorkspaceAppearance } from "@/lib/types/workspace";
import { mergeWorkspaceInCache } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { useUnsavedChanges } from "@/utils/jotai/UnsavedChanges";

function Section({ children }: { children: ReactNode }) {
	return (
		<Box as="section" borderTopWidth="1px" py="5">
			{children}
		</Box>
	);
}

/** Everything the owner can change about one workspace. Each part saves on its own. */
export function WorkspaceEditPage({
	workspace,
	itemCount,
	isOnlyWorkspace,
	onBack,
	onDeleted,
}: {
	workspace: Workspace;
	itemCount: number | null | undefined;
	isOnlyWorkspace: boolean;
	onBack: () => void;
	onDeleted: () => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspace.manager;
	const queryClient = useQueryClient();
	const topRef = useRef<HTMLDivElement>(null);
	const headingRef = useRef<HTMLHeadingElement>(null);

	// The card that was clicked is gone, and the page would open at the grid's scroll position.
	useEffect(() => {
		topRef.current?.scrollIntoView({ block: "start" });
		headingRef.current?.focus({ preventScroll: true });
	}, []);

	const savedAppearance: WorkspaceAppearance = {
		icon: workspace.icon ?? null,
		colorId: workspace.colorId ?? null,
	};
	// Null until it is edited, like the name.
	const [draft, setDraft] = useState<WorkspaceAppearance | null>(null);
	const appearance = draft ?? savedAppearance;
	const appearanceChanged =
		appearance.icon !== savedAppearance.icon ||
		appearance.colorId !== savedAppearance.colorId;

	const appearanceMutation = useMutation({
		mutationFn: (chosen: WorkspaceAppearance) =>
			setWorkspaceAppearance(workspace.id, chosen),
		onSuccess: (changed, chosen) => {
			mergeWorkspaceInCache(queryClient, workspace.id, {
				icon: changed.icon,
				colorId: changed.colorId,
			});
			// Keeps what was chosen while it was being saved.
			setDraft((current) => (current === chosen ? null : current));
			toaster.create({
				title: t.toasts.appearanceSaved,
				type: "success",
				closable: true,
			});
		},
		onError: () => {
			toaster.create({
				title: t.toasts.appearanceFailed,
				description: t.toasts.tryAgain,
				type: "error",
				closable: true,
			});
		},
	});
	// What is being saved is saved even if the page closes.
	const isBeingSaved =
		appearanceMutation.isPending && appearanceMutation.variables === draft;
	useUnsavedChanges(appearanceChanged && !isBeingSaved);

	return (
		<Box ref={topRef} scrollMarginTop="4">
			<Button variant="ghost" size="sm" ms="-2" mb="3" onClick={onBack}>
				<ChevronLeft />
				{t.backToGrid}
			</Button>

			<Flex gap="4" align="center" mb="5">
				<WorkspaceIconTile
					workspace={{ name: workspace.name, ...appearance }}
					size="lg"
				/>
				<VStack align="start" gap="2" minW={0}>
					<Heading
						ref={headingRef}
						tabIndex={-1}
						outline="none"
						size={{ base: "lg", md: "xl" }}
						fontWeight="semibold"
						letterSpacing="tight"
						lineHeight="short"
						overflowWrap="anywhere"
					>
						{workspace.name}
					</Heading>
					<HStack gap="4" rowGap="2" wrap="wrap">
						<WorkspaceBadges workspace={workspace} />
						<WorkspaceCounts
							boardCount={workspace.boardCount}
							itemCount={itemCount}
						/>
					</HStack>
				</VStack>
			</Flex>

			<Section>
				<WorkspaceNameForm workspace={workspace} />
			</Section>

			<Section>
				<WorkspaceAppearancePicker
					name={workspace.name}
					value={appearance}
					onChange={setDraft}
				/>
				<Button
					mt="5"
					variant="outline"
					disabled={!appearanceChanged || appearanceMutation.isPending}
					loading={appearanceMutation.isPending}
					onClick={() => appearanceMutation.mutate(appearance)}
				>
					{t.saveAppearanceBtn}
				</Button>
			</Section>

			<Section>
				<WorkspacePublicityRow workspace={workspace} />
			</Section>

			<Section>
				<Flex gap="3" justify="space-between" align="center" wrap="wrap">
					<Box flex="1" minW="16rem">
						<Heading
							as="h3"
							fontSize={{ base: "sm", md: "md" }}
							fontWeight="medium"
						>
							{t.deleteBtn}
						</Heading>
						{/* Not a tooltip: a disabled button opens none on touch or from the keyboard. */}
						<Text fontSize="xs" color="fg.muted" mt="1">
							{isOnlyWorkspace ? t.onlyWorkspaceHint : t.deleteHint}
						</Text>
					</Box>
					<DeleteWorkspaceDialog
						workspace={workspace}
						disabled={isOnlyWorkspace}
						onDeleted={onDeleted}
					/>
				</Flex>
			</Section>
		</Box>
	);
}
