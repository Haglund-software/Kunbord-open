import { CloseButton, createOverlay, Dialog, Portal } from "@chakra-ui/react";
import { useAtomValue, useSetAtom } from "jotai";
import { lazy, Suspense } from "react";
import type { SettingsTabId } from "@/components/settings/settingsTabIds";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { leavePageAtom } from "@/utils/jotai/UnsavedChanges";

const SettingsTab = lazy(() =>
	import("@/components/settings/SettingTabs").then((m) => ({
		default: m.SettingTabs,
	})),
);

const dialogId = "custom-settings-menu-dialog";

interface SettingsMenuOverlayDialogProps {
	initialTab?: SettingsTabId;
}

const dialog = createOverlay<SettingsMenuOverlayDialogProps>((props) => {
	const { initialTab, onOpenChange, ...overlayProps } = props;
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.nav;
	const leavePage = useSetAtom(leavePageAtom);
	return (
		<Dialog.Root
			unmountOnExit={true}
			id={dialogId}
			{...overlayProps}
			onOpenChange={(details) => leavePage(() => onOpenChange?.(details))}
			role="dialog"
			// The title is in the tabs, which load after the dialog opens.
			aria-label={t.settings}
			lazyMount={true}
			size={{ mdDown: "full", md: "cover" }}
			scrollBehavior="inside"
		>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content>
						{/* What is in it scrolls, not the body itself. */}
						<Dialog.Body display="flex" minH={0} p="0" overflow="hidden">
							<Suspense fallback={<SimpleLoader flex="1" />}>
								<SettingsTab initialTab={initialTab} />
							</Suspense>
						</Dialog.Body>
						<Dialog.CloseTrigger
							asChild
							top={{ base: "2", md: "3" }}
							insetEnd={{ base: "2", md: "4" }}
						>
							<CloseButton size="sm" />
						</Dialog.CloseTrigger>
					</Dialog.Content>
				</Dialog.Positioner>
			</Portal>
		</Dialog.Root>
	);
});

export function prefetchSettingsMenu() {
	void import("@/components/settings/SettingTabs");
}

export async function openSettingsMenu(tab?: SettingsTabId) {
	prefetchSettingsMenu();
	await dialog.open(dialogId, {
		initialTab: tab,
	});
}

/** For links to app pages, which would otherwise open behind the dialog. */
export async function closeSettingsMenu() {
	if (dialog.has(dialogId)) await dialog.close(dialogId);
}

export function SettingsMenuOverlayViewport() {
	return <dialog.Viewport />;
}
