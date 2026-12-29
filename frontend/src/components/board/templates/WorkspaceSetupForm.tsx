import {
	Field,
	Input,
	RadioCard,
	SimpleGrid,
	Text,
	VStack,
} from "@chakra-ui/react";
import type { ITranslations, Locale } from "@/i18n/translations";
import type { SetupChoices } from "./useSetupChoices";

/** Matches RenameWorkspaceRequest's MaxLength on the backend. */
const WORKSPACE_NAME_MAX = 50;

/** Each language is named in itself, whatever language the page is in. */
const LANGUAGE_OPTIONS: ReadonlyArray<{ value: Locale; label: string }> = [
	{ value: "en", label: "English" },
	{ value: "no", label: "Norsk" },
];

interface SetupFieldProps {
	s: ITranslations["boardTemplates"]["setup"];
	choices: SetupChoices;
	disabled: boolean;
}

interface NameFieldProps extends SetupFieldProps {
	nameMissing: boolean;
}

interface WorkspaceSetupFormProps extends NameFieldProps {
	/** Off for someone who can't use AI: the workspace's setting then stays as it is. */
	showAiChoice: boolean;
}

/** The workspace's name, language and AI setting, above the templates. */
export function WorkspaceSetupForm({
	nameMissing,
	showAiChoice,
	...props
}: WorkspaceSetupFormProps) {
	return (
		<VStack align="stretch" gap={6} w="full" maxW="xl" mx="auto">
			<NameField nameMissing={nameMissing} {...props} />
			<LanguageField {...props} />
			{showAiChoice && <AiField {...props} />}
		</VStack>
	);
}

function NameField({ s, choices, disabled, nameMissing }: NameFieldProps) {
	return (
		<Field.Root required invalid={nameMissing} disabled={disabled}>
			<Field.Label>
				{s.nameLabel}
				<Field.RequiredIndicator />
			</Field.Label>
			<Input
				value={choices.name}
				maxLength={WORKSPACE_NAME_MAX}
				onChange={(e) => choices.changeName(e.currentTarget.value)}
			/>
			{nameMissing ? (
				<Field.ErrorText>{s.nameRequired}</Field.ErrorText>
			) : (
				<Field.HelperText color="fg.muted">{s.nameHelper}</Field.HelperText>
			)}
		</Field.Root>
	);
}

function LanguageField({ s, choices, disabled }: SetupFieldProps) {
	return (
		<RadioCard.Root
			value={choices.language}
			onValueChange={(e) => {
				const picked = LANGUAGE_OPTIONS.find(({ value }) => value === e.value);
				if (picked) choices.changeLanguage(picked.value);
			}}
			variant="outline"
			colorPalette="gray"
			size="sm"
			orientation="horizontal"
			align="center"
			disabled={disabled}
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
	);
}

function AiField({ s, choices, disabled }: SetupFieldProps) {
	const options = [
		{ value: "off", label: s.aiOff, description: s.aiOffDescription },
		{ value: "on", label: s.aiOn, description: s.aiOnDescription },
	];

	return (
		<VStack align="stretch" gap={1.5}>
			<RadioCard.Root
				value={choices.aiEnabled ? "on" : "off"}
				onValueChange={(e) => choices.changeAiEnabled(e.value === "on")}
				variant="outline"
				colorPalette="gray"
				size="sm"
				orientation="horizontal"
				align="start"
				disabled={disabled}
			>
				<RadioCard.Label>{s.aiLabel}</RadioCard.Label>
				<SimpleGrid columns={{ base: 1, sm: 2 }} gap={3}>
					{options.map((option) => (
						<RadioCard.Item key={option.value} value={option.value}>
							<RadioCard.ItemHiddenInput />
							<RadioCard.ItemControl>
								<RadioCard.ItemContent>
									<RadioCard.ItemText>{option.label}</RadioCard.ItemText>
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
	);
}
