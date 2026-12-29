import { Container, Flex, Heading, Text, VStack } from "@chakra-ui/react";
import { useRef, useState } from "react";
import type { Locale } from "@/i18n/translations";
import { translations } from "@/i18n/translations";
import type { BoardTemplateId } from "@/lib/types/board";
import type { BoardTemplateChoice } from "./boardTemplateChoice";
import { boardTemplates } from "./boardTemplates";
import { TemplateCard } from "./TemplateCard";
import { useSetupChoices } from "./useSetupChoices";
import { WorkspaceSetupForm } from "./WorkspaceSetupForm";

interface SelectBoardTemplatesProps {
	locale: Locale;
	/** False for collaborators without admin rights: the cards show but cannot be applied. */
	canSelect: boolean;
	/** Shows the name, language and AI choices; only the owner can save them. */
	showSetup: boolean;
	/** False for someone who can't use AI: `showSetup` then leaves the AI choice out. */
	showAiChoice: boolean;
	workspaceName: string;
	/** The workspace's current AI setting; new workspaces start with it off. */
	aiEnabled: boolean;
	/**
	 * True once a template was applied: the workspace is back here only because
	 * its boards were deleted.
	 */
	completedOnboarding: boolean;
	onSelect: (choice: BoardTemplateChoice) => Promise<unknown>;
}

export function SelectBoardTemplates({
	canSelect,
	showSetup,
	showAiChoice,
	onSelect,
	...current
}: SelectBoardTemplatesProps) {
	const choices = useSetupChoices({ showSetup, ...current });
	const name = choices.name.trim();
	const nameMissing = showSetup && name.length === 0;

	const t = translations[choices.language].boardTemplates;
	const ownSubtitle = showSetup ? t.setup.subtitle : t.subtitle;

	// The ref stops a second click before the buttons are disabled.
	const isApplyingRef = useRef(false);
	const [applyingId, setApplyingId] = useState<BoardTemplateId | null>(null);
	const isApplying = applyingId !== null;

	const applyTemplate = async (templateId: BoardTemplateId) => {
		if (isApplyingRef.current || nameMissing) return;
		isApplyingRef.current = true;
		setApplyingId(templateId);
		try {
			await onSelect({
				templateId,
				locale: choices.language,
				setup: showSetup ? { name, aiEnabled: choices.aiEnabled } : undefined,
			});
		} catch (error) {
			console.error("Error selecting template:", error);
		} finally {
			isApplyingRef.current = false;
			setApplyingId(null);
		}
	};

	return (
		<Container maxW="3xl" py={{ base: 12, md: 20 }}>
			<VStack gap={10} align="stretch">
				<VStack gap={3}>
					<Heading
						as="h2"
						fontSize={{ base: "2xl", md: "4xl" }}
						fontWeight="bold"
						textAlign="center"
						color="fg"
					>
						{t.title}
					</Heading>
					<Text
						color="fg.muted"
						fontSize={{ base: "sm", md: "md" }}
						textAlign="center"
						maxW="md"
						mx="auto"
					>
						{canSelect ? ownSubtitle : t.adminOnlySubtitle}
					</Text>
				</VStack>

				{showSetup && (
					<WorkspaceSetupForm
						s={t.setup}
						choices={choices}
						disabled={isApplying}
						nameMissing={nameMissing}
						showAiChoice={showAiChoice}
					/>
				)}

				<Flex
					direction={{ base: "column", md: "row" }}
					gap={5}
					justify="center"
					align="stretch"
				>
					{boardTemplates(t).map((template) => (
						<TemplateCard
							key={template.id}
							t={t}
							template={template}
							disabled={!canSelect || isApplying || nameMissing}
							loading={applyingId === template.id}
							onUse={() => void applyTemplate(template.id)}
						/>
					))}
				</Flex>
			</VStack>
		</Container>
	);
}
