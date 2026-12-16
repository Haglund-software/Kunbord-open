import {
	Box,
	Button,
	CloseButton,
	Dialog,
	Field,
	HStack,
	Input,
	Kbd,
	NativeSelect,
	Portal,
	Presence,
	Separator,
	Span,
	VStack,
} from "@chakra-ui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { Sparkles } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { useState } from "react";
import { requestSettingsTab } from "@/components/settings/settingsNavConfig";
import { aiErrorToast } from "@/components/ui/common/aiErrorToast";
import {
	HotkeyLine,
	useDialogModEnter,
	useModKeyLabel,
} from "@/components/ui/common/HotkeyLine";
import { toaster } from "@/components/ui/common/toaster";
import { Tooltip } from "@/components/ui/common/tooltip";
import type { CategoryPromptPresetId } from "@/config/categoryPromptPresets";
import { CATEGORY_PROMPT_PRESETS } from "@/config/categoryPromptPresets";
import { translations } from "@/i18n/translations";
import { AI_DISABLED_CODE } from "@/lib/aiUsage";
import type { SuggestedCategory } from "@/lib/types/category";
import {
	SelectedWorkspaceIdAtom,
	useSelectedWorkspace,
} from "@/lib/workspace/selectedWorkspace";
import { isWorkspaceAccountOwner } from "@/lib/workspaceAccess";
import { generateCategoriesMutation, queryKeys } from "@/queries";
import { useAiAllowance } from "@/utils/hooks/useAiAllowance";
import { LocaleAtom } from "@/utils/jotai/Locale";

const PROMPT_MAX_CHARS = 50;

/** Matches the backend's `MaxExcludedSuggestions`; more are rejected. */
const MAX_EXCLUDED_SUGGESTIONS = 9;

type PromptMode = "preset" | "custom";

export function GenerateCategoriesPrompt({
	shownSuggestions,
	setSuggestedCategories,
}: {
	/** Names of the suggestions on screen, sent back so a new request gives different ones. */
	shownSuggestions: Array<string>;
	setSuggestedCategories: Dispatch<SetStateAction<Array<SuggestedCategory>>>;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.categories.manager;
	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const workspace = useSelectedWorkspace();
	const queryClient = useQueryClient();
	const modKey = useModKeyLabel();
	// The button only shows while AI is on, so the check always applies here.
	const { paused: aiPaused, pausedMessage: aiPausedMessage } = useAiAllowance(
		selectedWorkspaceId,
		true,
	);

	const [open, setOpen] = useState(false);
	const [promptMode, setPromptMode] = useState<PromptMode>("preset");
	const [selectedPresetId, setSelectedPresetId] =
		useState<CategoryPromptPresetId>(CATEGORY_PROMPT_PRESETS[0].id);
	const [customPrompt, setCustomPrompt] = useState("");

	const generateMutation = useMutation({
		...generateCategoriesMutation(selectedWorkspaceId ?? null),
		onSuccess: (generated) => {
			// The backend leaves out names the workspace already has, so this can be empty.
			if (generated.length === 0) {
				toaster.create({
					title: t.toasts.noNewSuggestions,
					type: "info",
					closable: true,
				});
				return;
			}
			setSuggestedCategories(
				generated.map((category, index) => ({
					...category,
					clientId: String(index),
				})),
			);
			closeDialog();
		},
		onError: async (error) => {
			const code = await aiErrorToast(error, {
				locale,
				fallbackTitle: t.toasts.generateFailed,
				fallbackDescription: t.toasts.tryAgain,
				viewerIsOwner: isWorkspaceAccountOwner(workspace),
				onViewUsage: () => requestSettingsTab("workspace-ai-usage"),
			});
			// Turned off since the settings loaded: refetching hides the generate button.
			if (code === AI_DISABLED_CODE) {
				closeDialog();
				void queryClient.invalidateQueries({
					queryKey: queryKeys.workspaceSettings(selectedWorkspaceId),
				});
			}
		},
	});

	function resetForm() {
		setPromptMode("preset");
		setSelectedPresetId(CATEGORY_PROMPT_PRESETS[0].id);
		setCustomPrompt("");
	}

	function closeDialog() {
		setOpen(false);
		resetForm();
	}

	function resolvePrompt(): string | null {
		if (promptMode === "preset") {
			const preset = CATEGORY_PROMPT_PRESETS.find(
				(p) => p.id === selectedPresetId,
			);
			return preset?.prompt ?? null;
		}
		const trimmed = customPrompt.trim();
		return trimmed.length > 0 ? trimmed : null;
	}

	function handleSubmit() {
		const prompt = resolvePrompt();
		if (!prompt || aiPaused) return;
		generateMutation.mutate({
			prompt,
			exclude: shownSuggestions.slice(-MAX_EXCLUDED_SUGGESTIONS),
		});
	}

	useDialogModEnter(handleSubmit, { enabled: open, role: "create" });

	const canSubmit = promptMode === "preset" || customPrompt.trim().length > 0;

	return (
		<Dialog.Root
			open={open}
			onOpenChange={(e) => {
				setOpen(e.open);
				if (!e.open) resetForm();
			}}
			lazyMount
		>
			{/* Out of tokens here: the button is off, and the tooltip says why. A disabled button gets no hover, so
			    the tooltip is on a wrapper. */}
			<Tooltip
				content={aiPausedMessage}
				disabled={!aiPaused}
				showArrow
				contentProps={{ maxW: "xs" }}
			>
				<Box as="span" display="inline-flex">
					<Dialog.Trigger asChild>
						<Button
							variant="outline"
							size="sm"
							loading={generateMutation.isPending}
							disabled={
								generateMutation.isPending || !selectedWorkspaceId || aiPaused
							}
						>
							<Sparkles />
							{t.generateBtn}
						</Button>
					</Dialog.Trigger>
				</Box>
			</Tooltip>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content>
						<Dialog.Header>
							<Dialog.Title>{t.generateDialogTitle}</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body display="grid" gap="4">
							<HStack gap="2">
								<Button
									size="sm"
									flex="1"
									variant={promptMode === "preset" ? "subtle" : "outline"}
									colorPalette={promptMode === "preset" ? "teal" : "gray"}
									onClick={() => setPromptMode("preset")}
								>
									{t.generateModePreset}
								</Button>
								<Button
									size="sm"
									flex="1"
									variant={promptMode === "custom" ? "subtle" : "outline"}
									colorPalette={promptMode === "custom" ? "teal" : "gray"}
									onClick={() => setPromptMode("custom")}
								>
									{t.generateModeCustom}
								</Button>
							</HStack>

							<Separator />

							<Presence
								present={promptMode === "preset"}
								lazyMount
								unmountOnExit
							>
								<Field.Root>
									<Field.Label>{t.generatePresetLabel}</Field.Label>
									<NativeSelect.Root size="sm">
										<NativeSelect.Field
											value={selectedPresetId}
											onChange={(e) =>
												setSelectedPresetId(
													e.target.value as CategoryPromptPresetId,
												)
											}
										>
											{CATEGORY_PROMPT_PRESETS.map((preset) => (
												<option key={preset.id} value={preset.id}>
													{t.generatePresetOptions[preset.id]}
												</option>
											))}
										</NativeSelect.Field>
										<NativeSelect.Indicator />
									</NativeSelect.Root>
								</Field.Root>
							</Presence>

							<Presence
								present={promptMode === "custom"}
								lazyMount
								unmountOnExit
							>
								<Field.Root>
									<Field.Label>{t.generateCustomLabel}</Field.Label>
									<Input
										size="sm"
										placeholder={t.generateCustomPlaceholder}
										value={customPrompt}
										maxLength={PROMPT_MAX_CHARS}
										autoFocus
										onChange={(e) =>
											setCustomPrompt(
												e.currentTarget.value.slice(0, PROMPT_MAX_CHARS),
											)
										}
									/>
									<Field.HelperText>
										<Span color="fg.muted" textStyle="xs">
											{customPrompt.length} / {PROMPT_MAX_CHARS}
										</Span>
									</Field.HelperText>
								</Field.Root>
							</Presence>
						</Dialog.Body>
						<Dialog.Footer gap="3" alignItems="center">
							<VStack align="start" gap="1" me="auto">
								<HotkeyLine
									label={t.generateSubmitBtn}
									keys={
										<>
											<Kbd>{modKey}</Kbd>+<Kbd>Enter</Kbd>
										</>
									}
								/>
								<HotkeyLine label={t.shortcutCancel} keys={<Kbd>Esc</Kbd>} />
							</VStack>
							<Dialog.ActionTrigger asChild>
								<Button variant="outline" disabled={generateMutation.isPending}>
									{t.cancelBtn}
								</Button>
							</Dialog.ActionTrigger>
							<Button
								colorPalette="teal"
								loading={generateMutation.isPending}
								disabled={generateMutation.isPending || !canSubmit}
								onClick={handleSubmit}
							>
								<Sparkles />
								{t.generateSubmitBtn}
							</Button>
						</Dialog.Footer>
						<Dialog.CloseTrigger asChild>
							<CloseButton size="sm" />
						</Dialog.CloseTrigger>
					</Dialog.Content>
				</Dialog.Positioner>
			</Portal>
		</Dialog.Root>
	);
}
