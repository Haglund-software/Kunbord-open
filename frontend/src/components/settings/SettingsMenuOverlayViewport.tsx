import {
	Box,
	CloseButton,
	createOverlay,
	Dialog,
	Portal,
	useBreakpointValue,
} from "@chakra-ui/react";
import { useAtomValue, useSetAtom } from "jotai";
import { lazy, Suspense } from "react";
import type { SettingsTabId } from "@/components/settings/settingsTabIds";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { leavePageAtom } from "@/utils/jotai/UnsavedChanges";
import { WorkspaceCombobox } from "../ui/workspace/WorkspaceCombobox";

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
	const isMobileViewport =
		useBreakpointValue({ base: true, md: false }) ?? false;
	return (
		<Dialog.Root
			unmountOnExit={true}
			id={dialogId}
			{...overlayProps}
			onOpenChange={(details) => leavePage(() => onOpenChange?.(details))}
			role="dialog"
			lazyMount={true}
			size={{ mdDown: "full", md: "cover" }}
			scrollBehavior="inside"
		>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content>
						<Dialog.Header>
							<Dialog.Title>{t.settings}</Dialog.Title>
							<Box justifySelf="end" minW={0} maxW="full">
								<WorkspaceCombobox isMobile={isMobileViewport} />
							</Box>
						</Dialog.Header>
						<Dialog.Body>
							<Suspense fallback={<SimpleLoader />}>
								<SettingsTab initialTab={initialTab} />
							</Suspense>
						</Dialog.Body>
						<Dialog.CloseTrigger asChild>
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
