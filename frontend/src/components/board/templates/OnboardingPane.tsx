import { Box, Container } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import type { WorkspaceSettings } from "@/lib/types/workspaceSettings";
import {
	SelectedWorkspaceIdAtom,
	useSelectedWorkspace,
} from "@/lib/workspace/selectedWorkspace";
import {
	canManageWorkspaceBoards,
	isWorkspaceAccountOwner,
	resolveWorkspacePermission,
} from "@/lib/workspaceAccess";
import { isSharedWorkspace } from "@/lib/workspacePublicity";
import { useCanUseAi } from "@/utils/hooks/useAiAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";
import type { BoardTemplateChoice } from "./boardTemplateChoice";
import { SelectBoardTemplates } from "./SelectBoardTemplates";

interface OnboardingPaneProps {
	settings: WorkspaceSettings | undefined;
	/** The chosen template is being applied: covers the choices meanwhile. */
	isApplying: boolean;
	onSelect: (choice: BoardTemplateChoice) => Promise<unknown>;
}

/** The template screen of a workspace without boards. */
export function OnboardingPane({
	settings,
	isApplying,
	onSelect,
}: OnboardingPaneProps) {
	const locale = useAtomValue(LocaleAtom);
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom);
	const workspace = useSelectedWorkspace();
	const canUseAi = useCanUseAi();

	// UI guard only; the backend enforces ManageBoards on POST /api/board/template.
	const canManageBoards =
		workspace !== null &&
		canManageWorkspaceBoards(
			isSharedWorkspace(workspace.publicity),
			resolveWorkspacePermission(workspace),
		);

	return (
		<Box position="relative" flex="1">
			<Box aria-hidden={isApplying || undefined} inert={isApplying}>
				<Container>
					<SelectBoardTemplates
						// A new workspace starts with fresh choices.
						key={workspaceId}
						locale={locale}
						canSelect={canManageBoards}
						// Renaming and the AI setting are the owner's.
						showSetup={canManageBoards && isWorkspaceAccountOwner(workspace)}
						showAiChoice={canUseAi}
						workspaceName={workspace?.name ?? ""}
						aiEnabled={
							settings?.preferences.isAiTextSuggestionsEnabled ?? false
						}
						completedOnboarding={settings?.completedOnboarding === true}
						onSelect={onSelect}
					/>
				</Container>
			</Box>
			{isApplying && (
				<ApplyingOverlay
					label={translations[locale].boardTemplates.applyingTemplate}
				/>
			)}
		</Box>
	);
}

interface ApplyingOverlayProps {
	label: string;
}

function ApplyingOverlay({ label }: ApplyingOverlayProps) {
	return (
		<Box
			role="dialog"
			aria-modal="true"
			aria-label={label}
			position="absolute"
			inset="0"
			zIndex="modal"
			display="flex"
			alignItems="center"
			justifyContent="center"
			bg="blackAlpha.600"
			pointerEvents="auto"
			aria-busy="true"
			aria-live="polite"
		>
			<SimpleLoader text={label} minH="auto" />
		</Box>
	);
}
