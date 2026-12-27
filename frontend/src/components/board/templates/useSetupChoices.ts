import { useState } from "react";
import { browserLocale } from "@/i18n/browserLocale";
import type { Locale } from "@/i18n/translations";
import { translations } from "@/i18n/translations";

const DEFAULT_WORKSPACE_NAMES = new Set<string>(
	Object.values(translations).map(
		(tr) => tr.boardTemplates.setup.defaultWorkspaceName,
	),
);

const isDefaultName = (name: string) =>
	DEFAULT_WORKSPACE_NAMES.has(name.trim());

/** A default name follows the chosen language; a name the user typed stays. */
function nameForLanguage(name: string, language: Locale) {
	return isDefaultName(name)
		? translations[language].boardTemplates.setup.defaultWorkspaceName
		: name;
}

interface SetupChoicesInput {
	locale: Locale;
	showSetup: boolean;
	workspaceName: string;
	aiEnabled: boolean;
	completedOnboarding: boolean;
}

export interface SetupChoices {
	language: Locale;
	name: string;
	aiEnabled: boolean;
	changeLanguage: (language: Locale) => void;
	changeName: (name: string) => void;
	changeAiEnabled: (aiEnabled: boolean) => void;
}

/**
 * The language, name and AI choices of the template screen. Each follows the
 * app until the user changes it.
 */
export function useSetupChoices({
	locale,
	showSetup,
	workspaceName,
	aiEnabled,
	completedOnboarding,
}: SetupChoicesInput): SetupChoices {
	const [pickedLanguage, setPickedLanguage] = useState<Locale | null>(null);
	const [pickedAi, setPickedAi] = useState<boolean | null>(null);
	const [editedName, setEditedName] = useState<string | null>(null);

	// A new account's first workspace still has the default name, so it starts
	// in the browser's language. Later workspaces, and a workspace back here
	// after its boards were deleted, keep the user's language.
	const isFirstWorkspace =
		showSetup && !completedOnboarding && isDefaultName(workspaceName);
	const suggestedLanguage = isFirstWorkspace ? browserLocale() : null;
	const language = pickedLanguage ?? suggestedLanguage ?? locale;

	return {
		language,
		name: editedName ?? nameForLanguage(workspaceName, language),
		aiEnabled: pickedAi ?? aiEnabled,
		changeLanguage: (next) => {
			setPickedLanguage(next);
			if (editedName !== null) setEditedName(nameForLanguage(editedName, next));
		},
		changeName: setEditedName,
		changeAiEnabled: setPickedAi,
	};
}
