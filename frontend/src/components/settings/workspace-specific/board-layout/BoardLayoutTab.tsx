import { SegmentGroup, Separator, Text } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { SettingsWorkspacePage } from "@/components/settings/SettingsWorkspacePage";
import {
	ControlRow,
	InlineToggle,
	PreferenceCard,
} from "@/components/settings/UserPreferences";
import { translations } from "@/i18n/translations";
import { BoardColumnLayout, CardDensity } from "@/lib/types/workspaceSettings";
import { useWorkspacePreferences } from "@/utils/hooks/useWorkspacePreferences";
import { LocaleAtom } from "@/utils/jotai/Locale";

export function BoardLayoutTab() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.userPreferences;
	const { data, isPending, isError, mutation } = useWorkspacePreferences();

	return (
		<SettingsWorkspacePage
			title={t.pages.boardLayout.title}
			description={t.pages.boardLayout.description}
		>
			{isError ? (
				<Text color="fg.muted">{t.loadFailed}</Text>
			) : isPending ? (
				<Text color="fg.muted">{t.loading}</Text>
			) : (
				<PreferenceCard title={t.sections.boardLayout}>
					<ControlRow
						label={t.controls.columnLayout}
						description={t.controls.columnLayoutDescription}
					>
						<SegmentGroup.Root
							size={"md"}
							disabled={mutation.isPending}
							value={String(data.preferences.columnLayout)}
							onValueChange={(e) => {
								if (Number(e.value) === data.preferences.columnLayout) return;
								mutation.mutate({
									columnLayout: Number(e.value),
								});
							}}
						>
							<SegmentGroup.Indicator />
							{[
								{
									label: t.options.auto,
									value: String(BoardColumnLayout.Auto),
								},
								{ label: "2", value: String(BoardColumnLayout.Two) },
								{ label: "3", value: String(BoardColumnLayout.Three) },
								{ label: "4", value: String(BoardColumnLayout.Four) },
							].map((item) => (
								<SegmentGroup.Item key={item.value} value={item.value}>
									<SegmentGroup.ItemText>{item.label}</SegmentGroup.ItemText>
									<SegmentGroup.ItemHiddenInput />
								</SegmentGroup.Item>
							))}
						</SegmentGroup.Root>
					</ControlRow>

					<Separator my="0" />

					<ControlRow
						label={t.controls.cardDensity}
						description={t.controls.cardDensityDescription}
					>
						<SegmentGroup.Root
							size="md"
							my="1"
							orientation="vertical"
							disabled={mutation.isPending}
							value={String(data.preferences.cardDensity)}
							onValueChange={(e) => {
								if (Number(e.value) === data.preferences.cardDensity) return;
								mutation.mutate({ cardDensity: Number(e.value) });
							}}
						>
							<SegmentGroup.Indicator />
							{[
								{
									label: t.options.compact,
									value: String(CardDensity.Compact),
								},
								{
									label: t.options.default,
									value: String(CardDensity.Default),
								},
								{
									label: t.options.comfortable,
									value: String(CardDensity.Comfortable),
								},
							].map((item) => (
								<SegmentGroup.Item key={item.value} value={item.value}>
									<SegmentGroup.ItemText>{item.label}</SegmentGroup.ItemText>
									<SegmentGroup.ItemHiddenInput />
								</SegmentGroup.Item>
							))}
						</SegmentGroup.Root>
					</ControlRow>

					<Separator my="0" />

					<InlineToggle
						label={t.controls.wrapColumns}
						description={t.controls.wrapColumnsDescription}
						checked={data.preferences.wrapColumns}
						disabled={mutation.isPending}
						onCheckedChange={(e) => mutation.mutate({ wrapColumns: e.checked })}
					/>
				</PreferenceCard>
			)}
		</SettingsWorkspacePage>
	);
}
