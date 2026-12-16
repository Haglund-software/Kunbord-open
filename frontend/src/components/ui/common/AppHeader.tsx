import { Bleed, Box, Button, Flex, HStack, Kbd } from "@chakra-ui/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { Link } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { Settings } from "lucide-react";
import {
	openSettingsMenu,
	prefetchSettingsMenu,
} from "@/components/settings/SettingsMenuOverlayViewport";
import { translations } from "@/i18n/translations";
import { Show } from "@/lib/auth/session";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { NotificationBell } from "../notifications/NotificationBell";
import { WorkspaceCombobox } from "../workspace/WorkspaceCombobox";
import { AppUserButton } from "./AppUserButton";
import { ConnectionStatus } from "./ConnectionStatus";
import { useModKeyLabel } from "./HotkeyLine";
import { KunbordWordmark } from "./KunbordWordmark";
import { Tooltip } from "./tooltip";
import { useCurrentAppView, ViewModeSegments } from "./ViewModeSwitch";
import { WorkspacePresenceIndicator } from "./WorkspacePresenceIndicator";

const logoLinkStyle = {
	textDecoration: "none",
	display: "flex",
	alignItems: "center",
} as const;

function DesktopAppHeader() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.nav;
	const onBoard = useCurrentAppView() !== null;

	return (
		<Flex
			w="full"
			align="center"
			gap="4"
			borderBottomWidth="thin"
			maxW="dvw"
			minH="11"
			ps="1"
			pe="1"
		>
			<HStack gap="4" align="center" flex="none">
				<Link to="/" style={logoLinkStyle} aria-label={`Kunbord, ${t.home}`}>
					<KunbordWordmark height="32px" />
				</Link>
			</HStack>

			<Show when="signed-in">
				<HStack
					align="center"
					me="4"
					my="1"
					flex="1"
					minW="0"
					justify="flex-end"
					gap="6"
				>
					<Box flex="none">
						<ConnectionStatus />
					</Box>
					<Box flex="none">
						<WorkspacePresenceIndicator />
					</Box>
					<Box flex="0 1 auto" minW="0" maxW="72">
						<WorkspaceCombobox isMobile={false} />
					</Box>
					{/* Fixed on the board, so switching views doesn't shift it. */}
					<Box me="6" w={onBoard ? "28" : undefined} flex="none">
						<ViewModeSegments />
					</Box>
					<Box flex="none">
						<NotificationBell />
					</Box>
					<HeaderSettingsButton />
					<Box flex="none">
						<AppUserButton />
					</Box>
				</HStack>
			</Show>
		</Flex>
	);
}

/**
 * Settings in one click, or Ctrl/⌘ + comma as in most desktop apps. It stays in the user menu too, where
 * people also look for it.
 */
function HeaderSettingsButton() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.nav;
	const modKey = useModKeyLabel();

	useHotkey("Mod+,", () => void openSettingsMenu());

	return (
		<Tooltip
			openDelay={400}
			content={
				<HStack gap="1">
					<Kbd size="sm">{modKey}</Kbd>
					<Kbd size="sm">,</Kbd>
				</HStack>
			}
		>
			<Button
				variant="ghost"
				size="sm"
				flex="none"
				onPointerEnter={() => prefetchSettingsMenu()}
				onFocus={() => prefetchSettingsMenu()}
				onClick={() => void openSettingsMenu()}
			>
				<Settings />
				{t.settings}
			</Button>
		</Tooltip>
	);
}

export function AppHeader() {
	return (
		<Bleed
			position="sticky"
			top="0"
			zIndex="sticky"
			hideBelow="lg"
			w="full"
			as="nav"
			bg="bg"
		>
			<DesktopAppHeader />
		</Bleed>
	);
}
