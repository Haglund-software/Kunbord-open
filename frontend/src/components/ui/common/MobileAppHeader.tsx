import {
	Bleed,
	Box,
	Flex,
	Float,
	Icon,
	Presence,
	Select,
	Text,
} from "@chakra-ui/react";
import { useAtomValue, useSetAtom } from "jotai";
import type { LucideIcon } from "lucide-react";
import {
	Archive,
	ListChecks,
	Plus,
	Settings,
	SquareKanban,
	X,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { BulkPropertySelects } from "@/components/board/multiselect/BulkPropertySelects";
import { openSettingsMenu } from "@/components/settings/SettingsMenuOverlayViewport";
import { translations } from "@/i18n/translations";
import { Show } from "@/lib/auth/session";
import { hasBoardsAtom } from "@/lib/hooks/boardsStore";
import {
	useMultiselectMode,
	useSelectedItemIds,
} from "@/utils/hooks/useMultiselectMode";
import { useOpenNewItem } from "@/utils/hooks/useOpenNewItem";
import { useWorkspaceItemAccess } from "@/utils/hooks/useWorkspaceItemAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";
import {
	archiveSelectedOpenAtom,
	multiselectHostReadyAtom,
} from "@/utils/jotai/Multiselect";
import { MOBILE_APP_DOCK_HEIGHT } from "./mobileAppDock";
import { useAppViewSwitch } from "./ViewModeSwitch";

function DockButton({
	icon: IconComp,
	label,
	active = false,
	disabled = false,
	badge,
	onClick,
	...button
}: {
	icon: LucideIcon;
	label: string;
	active?: boolean;
	badge?: ReactNode;
} & ComponentProps<"button">) {
	return (
		<Flex
			asChild
			direction="column"
			align="center"
			justify="center"
			gap="0.5"
			flex="1"
			minW="0"
			h="full"
			color={disabled ? "fg.subtle" : active ? "fg" : "fg.muted"}
			cursor={disabled ? "not-allowed" : onClick ? "pointer" : "default"}
			aria-current={active ? "page" : undefined}
		>
			<button type="button" disabled={disabled} onClick={onClick} {...button}>
				<Box position="relative">
					<Icon size="md">
						<IconComp strokeWidth={active ? 2.5 : 2} />
					</Icon>
					{badge}
				</Box>
				<Text fontSize="2xs" fontWeight={active ? "semibold" : "medium"}>
					{label}
				</Text>
			</button>
		</Flex>
	);
}

function DockSlot({ children }: { children: ReactNode }) {
	return (
		<Flex align="center" justify="center" flex="1" minW="0" h="full">
			{children}
		</Flex>
	);
}

/** Dock shown while multiselect mode is on: bulk actions and a way out. */
function MultiselectDock() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.multiselect;
	const { setActive } = useMultiselectMode();
	const count = useSelectedItemIds().size;
	const setArchiveOpen = useSetAtom(archiveSelectedOpenAtom);
	const { canDeleteItems } = useWorkspaceItemAccess();

	return (
		<Flex
			align="stretch"
			h="full"
			px="1"
			role="toolbar"
			aria-label={t.toolbarAria}
		>
			<DockButton
				icon={X}
				label={t.done}
				onClick={() => setActive(false)}
				badge={
					count > 0 ? (
						<Float placement="top-end">
							<Box
								minW="4"
								h="4"
								px="1"
								rounded="full"
								colorPalette="blue"
								bg="colorPalette.solid"
								color="colorPalette.contrast"
								fontSize="2xs"
								fontWeight="semibold"
								lineHeight="4"
								textAlign="center"
								fontVariantNumeric="tabular-nums"
								aria-label={t.itemSelected(count)}
							>
								{count}
							</Box>
						</Float>
					) : null
				}
			/>
			<BulkPropertySelects
				css={{ flex: "1", minWidth: "0" }}
				renderTrigger={({ icon, label }) => (
					<Select.Trigger asChild unstyled w="full" aria-label={label}>
						<DockButton icon={icon} label={label} disabled={count === 0} />
					</Select.Trigger>
				)}
			/>
			{canDeleteItems && (
				<DockButton
					icon={Archive}
					label={t.archive}
					disabled={count === 0}
					onClick={() => setArchiveOpen(true)}
				/>
			)}
		</Flex>
	);
}

export function MobileAppHeader() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.nav;
	// Null off the board page: no view is current; both go there.
	const { current: appView, select: go } = useAppViewSwitch();
	const openNewItem = useOpenNewItem();
	const hasBoards = useAtomValue(hasBoardsAtom);
	const { canEditItems, canDeleteItems } = useWorkspaceItemAccess();
	const canAddItems = (hasBoards && canEditItems) || canDeleteItems;
	const { isActive: multiselectActive, setActive: setMultiselect } =
		useMultiselectMode();
	const multiselectHostReady = useAtomValue(multiselectHostReadyAtom);
	const showMultiselectDock = multiselectActive && multiselectHostReady;

	return (
		<Bleed
			hideFrom="lg"
			position="sticky"
			bottom="0"
			roundedTop="sm"
			bg="bg"
			zIndex="docked"
			w="full"
			as="nav"
			h={MOBILE_APP_DOCK_HEIGHT}
			pb="env(safe-area-inset-bottom)"
			// Own view-transition layer, or the sliding pane paints over the dock.
			style={{ viewTransitionName: "mobile-dock" }}
			borderTopWidth="thin"
			borderColor="border"
		>
			<Show when="signed-in">
				<Box position="relative" h="full" overflow="hidden">
					<Presence
						present={!showMultiselectDock}
						skipAnimationOnMount
						position="absolute"
						inset="0"
						animationName={{
							_open: "slide-from-top-full, fade-in",
							_closed: "slide-to-top-full, fade-out",
						}}
						animationDuration="moderate"
					>
						<Flex align="stretch" h="full" px="1">
							<DockButton
								icon={SquareKanban}
								label={t.viewBoard}
								active={appView === "kanban"}
								onClick={() => go("kanban")}
							/>
							<DockButton
								icon={Archive}
								label={t.archiveView}
								active={appView === "archive"}
								onClick={() => go("archive")}
							/>
							{/* Opens the new-item dialog; the board is chosen inside it. */}
							<DockSlot>
								<Box
									asChild
									display="inline-flex"
									alignItems="center"
									justifyContent="center"
									boxSize="10"
									rounded="full"
									borderWidth="1px"
									borderColor="border.emphasized"
									bg="bg.muted"
									color="fg"
								>
									<button
										type="button"
										aria-label={t.dockAdd}
										disabled={!canAddItems}
										onClick={() => openNewItem()}
									>
										<Plus />
									</button>
								</Box>
							</DockSlot>
							<DockButton
								icon={ListChecks}
								label={t.dockSelect}
								// Not tied to the board being mounted, so it holds steady across view switches.
								disabled={!canEditItems || !hasBoards}
								onClick={() => {
									if (appView !== "kanban") go("kanban");
									setMultiselect(true);
								}}
							/>
							{/* Settings in one tap; manage account and sign out are on its Account page. */}
							<DockButton
								icon={Settings}
								label={t.settings}
								onClick={() => void openSettingsMenu()}
							/>
						</Flex>
					</Presence>
					<Presence
						present={showMultiselectDock}
						skipAnimationOnMount
						lazyMount
						unmountOnExit
						position="absolute"
						inset="0"
						animationName={{
							_open: "slide-from-bottom-full, fade-in",
							_closed: "slide-to-bottom-full, fade-out",
						}}
						animationDuration="moderate"
					>
						<MultiselectDock />
					</Presence>
				</Box>
			</Show>
		</Bleed>
	);
}
