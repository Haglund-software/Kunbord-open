import { Box, chakra, Menu, Portal, Text } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { KeyRound, LogOut, Settings } from "lucide-react";
import { useEffect } from "react";
import {
	openSettingsMenu,
	prefetchSettingsMenu,
} from "@/components/settings/SettingsMenuOverlayViewport";
import { translations } from "@/i18n/translations";
import { useAuth, useSignOut } from "@/lib/auth/session";
import { userInfoQuery } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { CollaboratorAvatar } from "./CollaboratorAvatar";

/**
 * The signed-in user's menu in the desktop header: who is signed in, Settings, the Account settings tab, and
 * Sign out. The mobile dock has a Settings button instead, and Sign out is on the Account tab there.
 */
export function AppUserButton() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.nav;
	const tAccount = translations[locale].settings.account;
	const { isSignedIn, session } = useAuth();
	const { data: userInfo } = useQuery(userInfoQuery(isSignedIn === true));
	const signOut = useSignOut();
	const maskedEmail = session?.maskedEmail ?? "";
	const username = userInfo?.username.trim() ?? "";

	// The menu items open settings at once, so warm its chunk up front.
	useEffect(() => {
		prefetchSettingsMenu();
	}, []);

	return (
		<Menu.Root
			lazyMount
			positioning={{ placement: "bottom-end" }}
			onSelect={({ value }) => {
				if (value === "settings") void openSettingsMenu();
				else if (value === "account") void openSettingsMenu("account");
				else if (value === "sign-out") void signOut();
			}}
		>
			<Menu.Trigger asChild>
				<chakra.button
					type="button"
					display="flex"
					rounded="full"
					cursor="pointer"
					focusRing="outside"
					aria-label={tAccount.userMenuLabel}
				>
					<CollaboratorAvatar
						name={username || maskedEmail}
						avatarUrl={undefined}
						hexCode={userInfo?.avatarColor?.hexCode}
						size="sm"
					/>
				</chakra.button>
			</Menu.Trigger>
			<Portal>
				<Menu.Positioner>
					<Menu.Content minW="56" maxW="xs">
						<Box px="2" py="1.5">
							{username ? (
								<Text fontWeight="medium" lineClamp={1}>
									{username}
								</Text>
							) : null}
							<Text fontSize="sm" color="fg.muted" lineClamp={1}>
								{maskedEmail}
							</Text>
						</Box>
						<Menu.Separator />
						<Menu.Item cursor="pointer" value="settings">
							<Settings size={16} />
							{t.settings}
						</Menu.Item>
						<Menu.Item cursor="pointer" value="account">
							<KeyRound size={16} />
							{tAccount.manageAccount}
						</Menu.Item>
						<Menu.Separator />
						<Menu.Item cursor="pointer" value="sign-out">
							<LogOut size={16} />
							{tAccount.signOut}
						</Menu.Item>
					</Menu.Content>
				</Menu.Positioner>
			</Portal>
		</Menu.Root>
	);
}
