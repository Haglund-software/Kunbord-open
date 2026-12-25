import {
	Box,
	Button,
	Container,
	Field,
	Flex,
	Heading,
	HStack,
	IconButton,
	Input,
	RadioCard,
	Separator,
	SimpleGrid,
	Text,
	VStack,
} from "@chakra-ui/react";
import { CircleHelp } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Tooltip } from "@/components/ui/common/tooltip";
import { browserLocale } from "@/i18n/browserLocale";
import type { Locale } from "@/i18n/translations";
import { translations } from "@/i18n/translations";
import { BoardTemplateId } from "@/lib/types/board";

/** Matches DatabaseDefaults.TemplateBoardRow.ColorLabelKey order (three-column template). */
const THREE_TEMPLATE_COLOR_KEYS = [
	"To do",
	"In Progress",
	"Completed",
] as const;

/** Matches DatabaseDefaults.TemplateBoardRow.ColorLabelKey order (four-column template). */
const FOUR_TEMPLATE_COLOR_KEYS = [
	"Backlog",
	"In Progress",
	"Review",
	"Completed",
] as const;

/** Same semantic keys as BoardController stripe colour map (English labels). */
const boardAccentColors: Record<string, string> = {
	Backlog: "#7f8c8d",
	"To do": "#7f8c8d",
	"In Progress": "#e67e22",
	Review: "#3498db",
	Completed: "#2ecc71",
};

interface TemplateCardModel {
	id: BoardTemplateId;
	label: string;
	blurb: string;
	detail: string;
	helpAria: string;
	boardNames: ReadonlyArray<string>;
	colorKeys: ReadonlyArray<string>;
}

/** Matches RenameWorkspaceRequest's MaxLength on the backend. */
const WORKSPACE_NAME_MAX = 50;

type AiChoice = "off" | "on";

/** Each language is named in itself, whatever language the page is in. */
const LANGUAGE_OPTIONS: ReadonlyArray<{ value: Locale; label: string }> = [
	{ value: "en", label: "English" },
	{ value: "no", label: "Norsk" },
];

const DEFAULT_WORKSPACE_NAMES = new Set<string>(
	Object.values(translations).map(
		(tr) => tr.boardTemplates.setup.defaultWorkspaceName,
	),
);

/** A default name follows the chosen language; a name the user typed stays. */
function nameForLanguage(name: string, language: Locale) {
	return DEFAULT_WORKSPACE_NAMES.has(name.trim())
		? translations[language].boardTemplates.setup.defaultWorkspaceName
		: name;
}

export interface WorkspaceSetup {
	name: string;
	aiEnabled: boolean;
}

export interface BoardTemplateChoice {
	templateId: BoardTemplateId;
	/** Language of the board names, and the account language to save. */
	locale: Locale;
	/**
	 * Left out when the setup choices are hidden: the workspace keeps its name
	 * and AI setting.
	 */
	setup?: WorkspaceSetup;
}

interface SelectBoardTemplatesProps {
	locale: Locale;
	/** False for collaborators without admin rights: the cards show but cannot be applied. */
	canSelect: boolean;
	/** Shows the name, language and AI choices; only the owner can save them. */
	showSetup: boolean;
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
	locale,
	canSelect,
	showSetup,
	workspaceName,
	aiEnabled,
	completedOnboarding,
	onSelect,
}: SelectBoardTemplatesProps) {
	// Each choice follows the app until the user changes it here.
	const [pickedLanguage, setPickedLanguage] = useState<Locale | null>(null);
	const [pickedAi, setPickedAi] = useState<AiChoice | null>(null);
	const [editedName, setEditedName] = useState<string | null>(null);
	// A new account's first workspace still has the default name, so it starts
	// in the browser's language. Later workspaces, and a workspace back here
	// after its boards were deleted, keep the user's language.
	const suggestedLanguage =
		showSetup &&
		!completedOnboarding &&
		DEFAULT_WORKSPACE_NAMES.has(workspaceName.trim())
			? browserLocale()
			: null;
	const language = pickedLanguage ?? suggestedLanguage ?? locale;
	const ai: AiChoice = pickedAi ?? (aiEnabled ? "on" : "off");
	const name = editedName ?? nameForLanguage(workspaceName, language);
	const trimmedName = name.trim();
	const nameMissing = showSetup && trimmedName.length === 0;

	const t = translations[language].boardTemplates;
	const s = t.setup;
	const selectBusyRef = useRef(false);
	const [selectingTemplateId, setSelectingTemplateId] =
		useState<BoardTemplateId | null>(null);
	const busy = selectingTemplateId !== null;

	const changeLanguage = (next: Locale) => {
		setPickedLanguage(next);
		if (editedName !== null) setEditedName(nameForLanguage(editedName, next));
	};

	const aiOptions: ReadonlyArray<{
		value: AiChoice;
		label: string;
		description: string;
	}> = [
		{ value: "off", label: s.aiOff, description: s.aiOffDescription },
		{ value: "on", label: s.aiOn, description: s.aiOnDescription },
	];

	const templates: Array<TemplateCardModel> = useMemo(
		() => [
			{
				id: BoardTemplateId.three,
				label: t.threeColumn.title,
				blurb: t.threeColumn.blurb,
				detail: t.threeColumn.detail,
				helpAria: t.threeColumn.helpAria,
				boardNames: t.threeColumn.boardNames,
				colorKeys: THREE_TEMPLATE_COLOR_KEYS,
			},
			{
				id: BoardTemplateId.four,
				label: t.fourColumn.title,
				blurb: t.fourColumn.blurb,
				detail: t.fourColumn.detail,
				helpAria: t.fourColumn.helpAria,
				boardNames: t.fourColumn.boardNames,
				colorKeys: FOUR_TEMPLATE_COLOR_KEYS,
			},
		],
		[t],
	);

	const handleSelect = async (templateId: BoardTemplateId) => {
		if (selectBusyRef.current || nameMissing) return;
		selectBusyRef.current = true;
		setSelectingTemplateId(templateId);
		try {
			await onSelect({
				templateId,
				locale: language,
				...(showSetup
					? { setup: { name: trimmedName, aiEnabled: ai === "on" } }
					: {}),
			});
		} catch (error) {
			console.error("Error selecting template:", error);
		} finally {
			selectBusyRef.current = false;
			setSelectingTemplateId(null);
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
						{!canSelect
							? t.adminOnlySubtitle
							: showSetup
								? s.subtitle
								: t.subtitle}
					</Text>
				</VStack>

				{showSetup ? (
					<VStack align="stretch" gap={6} w="full" maxW="xl" mx="auto">
						<Field.Root required invalid={nameMissing} disabled={busy}>
							<Field.Label>
								{s.nameLabel}
								<Field.RequiredIndicator />
							</Field.Label>
							<Input
								value={name}
								maxLength={WORKSPACE_NAME_MAX}
								onChange={(e) => setEditedName(e.currentTarget.value)}
							/>
							{nameMissing ? (
								<Field.ErrorText>{s.nameRequired}</Field.ErrorText>
							) : (
								<Field.HelperText color="fg.muted">
									{s.nameHelper}
								</Field.HelperText>
							)}
						</Field.Root>

						<RadioCard.Root
							value={language}
							onValueChange={(e) => {
								if (e.value === "en" || e.value === "no")
									changeLanguage(e.value);
							}}
							variant="outline"
							colorPalette="gray"
							size="sm"
							orientation="horizontal"
							align="center"
							disabled={busy}
						>
							<RadioCard.Label>{s.languageLabel}</RadioCard.Label>
							<SimpleGrid columns={2} gap={3}>
								{LANGUAGE_OPTIONS.map((option) => (
									<RadioCard.Item key={option.value} value={option.value}>
										<RadioCard.ItemHiddenInput />
										<RadioCard.ItemControl>
											<RadioCard.ItemText>{option.label}</RadioCard.ItemText>
											<RadioCard.ItemIndicator />
										</RadioCard.ItemControl>
									</RadioCard.Item>
								))}
							</SimpleGrid>
						</RadioCard.Root>

						<VStack align="stretch" gap={1.5}>
							<RadioCard.Root
								value={ai}
								onValueChange={(e) => {
									if (e.value === "off" || e.value === "on")
										setPickedAi(e.value);
								}}
								variant="outline"
								colorPalette="gray"
								size="sm"
								orientation="horizontal"
								align="start"
								disabled={busy}
							>
								<RadioCard.Label>{s.aiLabel}</RadioCard.Label>
								<SimpleGrid columns={{ base: 1, sm: 2 }} gap={3}>
									{aiOptions.map((option) => (
										<RadioCard.Item key={option.value} value={option.value}>
											<RadioCard.ItemHiddenInput />
											<RadioCard.ItemControl>
												<RadioCard.ItemContent>
													<RadioCard.ItemText>
														{option.label}
													</RadioCard.ItemText>
													<RadioCard.ItemDescription>
														{option.description}
													</RadioCard.ItemDescription>
												</RadioCard.ItemContent>
												<RadioCard.ItemIndicator />
											</RadioCard.ItemControl>
										</RadioCard.Item>
									))}
								</SimpleGrid>
							</RadioCard.Root>
							<Text fontSize="xs" color="fg.muted">
								{s.aiHelper}
							</Text>
						</VStack>
					</VStack>
				) : null}

				<Flex
					direction={{ base: "column", md: "row" }}
					gap={5}
					justify="center"
					align="stretch"
				>
					{templates.map((template) => {
						return (
							<Flex
								key={template.id}
								direction="column"
								flex="1"
								minW={0}
								borderWidth="1px"
								borderColor="border"
								rounded="xl"
								p={6}
								transition="all 0.15s ease"
								_hover={{
									borderColor: "fg.muted",
								}}
							>
								<VStack align="stretch" gap={2}>
									<HStack gap={2} align="center" justify="space-between">
										<Heading
											as="h3"
											fontSize="lg"
											fontWeight="semibold"
											color="fg"
											flex={1}
											lineClamp={2}
										>
											{template.label}
										</Heading>
										<Tooltip
											content={template.detail}
											openDelay={200}
											showArrow
											contentProps={{ maxW: "xs", textStyle: "sm" }}
										>
											<IconButton
												aria-label={template.helpAria}
												variant="ghost"
												size="sm"
												colorPalette="gray"
												flexShrink={0}
											>
												<CircleHelp size={18} strokeWidth={2} />
											</IconButton>
										</Tooltip>
									</HStack>
									<Text color="fg.muted" fontSize="sm" lineHeight="snug">
										{template.blurb}
									</Text>
									<Text color="fg.muted" fontSize="xs">
										{t.columnsLabel(template.boardNames.length)}
									</Text>
								</VStack>

								<VStack flex={1} gap={0} align="stretch" mt={5} minH={0}>
									{template.boardNames.map((board, i) => {
										const colorKey = template.colorKeys[i] ?? "";
										const accent = boardAccentColors[colorKey] ?? "#888";
										return (
											// Board names are unique within a template.
											<Box key={board}>
												<HStack gap={3} py={2.5}>
													<Box
														w="2px"
														h="5"
														rounded="full"
														bg={accent}
														flexShrink={0}
													/>
													<Text fontSize="sm" color="fg">
														{board}
													</Text>
												</HStack>
												{i < template.boardNames.length - 1 && (
													<Separator borderColor="border.muted" />
												)}
											</Box>
										);
									})}
								</VStack>

								<Box pt={5} flexShrink={0}>
									<Button
										w="full"
										size="sm"
										variant="outline"
										disabled={!canSelect || busy || nameMissing}
										loading={selectingTemplateId === template.id}
										onClick={() => handleSelect(template.id)}
									>
										{t.useTemplate}
									</Button>
								</Box>
							</Flex>
						);
					})}
				</Flex>
			</VStack>
		</Container>
	);
}
