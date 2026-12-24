import {
	NativeSelect,
	SegmentGroup,
	Separator,
	Stack,
	Text,
} from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { useTheme } from "next-themes";
import { SettingsWorkspacePage } from "@/components/settings/SettingsWorkspacePage";
import {
	ControlRow,
	InlineToggle,
	PreferenceCard,
} from "@/components/settings/UserPreferences";
import { PrivacyOptionRows } from "@/components/ui/legal/PrivacyOptionRows";
import type { Locale } from "@/i18n/translations";
import { translations } from "@/i18n/translations";
import { UMAMI_CONFIG } from "@/lib/analytics/umami";
import {
	NO_ANALYTICS,
	normalizeAnalyticsOptions,
} from "@/lib/consent/privacyChoices";
import { AppTheme } from "@/lib/types/userPreferences";
import { appThemeToNextThemes } from "@/utils/appTheme";
import { useUserPreferences } from "@/utils/hooks/useUserPreferences";
import { LocaleAtom } from "@/utils/jotai/Locale";
import {
	PrivacyChoicesAtom,
	useSavePrivacyChoices,
} from "@/utils/jotai/PrivacyChoices";
import { EmailNotificationsCard } from "./EmailNotificationsCard";

/**
 * The same choices as the privacy dialog, saved on each change. Settings is
 * itself a dialog, so this shows the options here instead of opening a second
 * dialog on top.
 */
function PrivacyCard() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.privacyChoices.settings;
	const choices = useAtomValue(PrivacyChoicesAtom);
	const save = useSavePrivacyChoices();

	return (
		<PreferenceCard title={t.title}>
			<Stack gap="2">
				<Text fontSize="sm" color="fg.muted">
					{t.description}
				</Text>
				<PrivacyOptionRows
					idPrefix="privacy-settings"
					value={choices ? normalizeAnalyticsOptions(choices) : NO_ANALYTICS}
					disabled={choices === undefined}
					onChange={save}
				/>
			</Stack>
		</PreferenceCard>
	);
}

/**
 * The signed-in user's own preferences. All but the email notifications apply in every workspace. Language,
 * appearance, display and accessibility were four tabs of one or two controls each; one page is easier to find
 * and scan.
 */
export function PreferencesSettingsTab() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.userPreferences;
	const tLanguage = translations[locale].settings.language;
	const { setTheme } = useTheme();
	const { data, isPending, isError, mutation } = useUserPreferences();
	const currentLocale = data?.locale ?? locale;

	return (
		<SettingsWorkspacePage
			title={t.pages.preferences.title}
			description={t.pages.preferences.description}
		>
			<Stack gap="4">
				{/* Not behind the load: language must work if preferences fail. */}
				<PreferenceCard title={tLanguage.title}>
					<Stack gap="2">
						<Text fontSize="sm" color="fg.muted">
							{tLanguage.description}
						</Text>
						<NativeSelect.Root
							disabled={mutation.isPending}
							size="md"
							maxW="sm"
						>
							<NativeSelect.Field
								aria-label={tLanguage.title}
								value={currentLocale}
								onChange={(e) => {
									const newLocale = e.target.value as Locale;
									if (newLocale === currentLocale) return;
									mutation.mutate({ locale: newLocale });
								}}
							>
								<option value="en">{tLanguage.languageOptions.en}</option>
								<option value="no">{tLanguage.languageOptions.no}</option>
							</NativeSelect.Field>
							<NativeSelect.Indicator />
						</NativeSelect.Root>
					</Stack>
				</PreferenceCard>

				{isError ? (
					<Text color="fg.muted">{t.loadFailed}</Text>
				) : isPending ? (
					<Text color="fg.muted">{t.loading}</Text>
				) : (
					<>
						<PreferenceCard title={t.sections.appearance}>
							<ControlRow
								label={t.controls.theme}
								description={t.controls.themeDescription}
							>
								<SegmentGroup.Root
									size="md"
									my="1"
									disabled={mutation.isPending}
									value={String(data.theme)}
									onValueChange={(e) => {
										if (Number(e.value) === data.theme) return;
										const newTheme = Number(e.value);
										setTheme(appThemeToNextThemes(newTheme));
										mutation.mutate({ theme: newTheme });
									}}
								>
									<SegmentGroup.Indicator />
									{[
										{ label: t.options.system, value: String(AppTheme.System) },
										{ label: t.options.light, value: String(AppTheme.Light) },
										{ label: t.options.dark, value: String(AppTheme.Dark) },
									].map((item) => (
										<SegmentGroup.Item key={item.value} value={item.value}>
											<SegmentGroup.ItemText>
												{item.label}
											</SegmentGroup.ItemText>
											<SegmentGroup.ItemHiddenInput />
										</SegmentGroup.Item>
									))}
								</SegmentGroup.Root>
							</ControlRow>
						</PreferenceCard>

						<PreferenceCard title={t.sections.display}>
							<InlineToggle
								label={t.controls.itemCount}
								description={t.controls.itemCountDescription}
								checked={data.showItemCount}
								disabled={mutation.isPending}
								onCheckedChange={(e) =>
									mutation.mutate({ showItemCount: e.checked })
								}
							/>
							<Separator my="0" />
							<InlineToggle
								label={t.controls.boardDescriptions}
								description={t.controls.boardDescriptionsDescription}
								checked={data.showBoardDescriptions}
								disabled={mutation.isPending}
								onCheckedChange={(e) =>
									mutation.mutate({ showBoardDescriptions: e.checked })
								}
							/>
							<Separator my="0" />
							<InlineToggle
								label={t.controls.stripedBoards}
								description={t.controls.stripedBoardsDescription}
								checked={data.stripedBoards}
								disabled={mutation.isPending}
								onCheckedChange={(e) =>
									mutation.mutate({ stripedBoards: e.checked })
								}
							/>
							<Separator my="0" />
							<InlineToggle
								label={t.controls.boardTableView}
								description={t.controls.boardTableViewDescription}
								checked={data.enableBoardTableView}
								disabled={mutation.isPending}
								onCheckedChange={(e) =>
									mutation.mutate({ enableBoardTableView: e.checked })
								}
							/>
						</PreferenceCard>

						<PreferenceCard title={t.sections.accessibility}>
							<InlineToggle
								label={t.controls.animations}
								description={t.controls.animationsDescription}
								checked={data.animationsEnabled}
								disabled={mutation.isPending}
								onCheckedChange={(e) =>
									mutation.mutate({ animationsEnabled: e.checked })
								}
							/>
						</PreferenceCard>
					</>
				)}

				{/* Has its own query, so it is not behind the load either. */}
				<EmailNotificationsCard />

				{/* Saved in this browser, not the account: not behind the load. Without Umami there is nothing to choose. */}
				{UMAMI_CONFIG !== null && <PrivacyCard />}
			</Stack>
		</SettingsWorkspacePage>
	);
}
