import type { BadgeProps } from "@chakra-ui/react";
import { Badge, Icon, Text } from "@chakra-ui/react";
import { HubConnectionState } from "@microsoft/signalr";
import { useAtomValue } from "jotai";
import { Users, Wifi, WifiOff } from "lucide-react";
import type {
	KeyboardEvent,
	MouseEvent,
	PointerEvent,
	ReactElement,
} from "react";
import { cloneElement, useContext } from "react";
import { translations } from "@/i18n/translations";
import { useWorkspacePresenceCount } from "@/lib/hooks/useWorkspacePresenceCount";
import { SignalRContext } from "@/lib/signalr/WorkspaceHubProvider";
import type { Workspace } from "@/lib/types/workspace";
import { isSharedWorkspace } from "@/lib/workspacePublicity";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** Stops the tap from also toggling a surrounding menu trigger. */
function swallow(event: MouseEvent | PointerEvent | KeyboardEvent) {
	event.stopPropagation();
}

/**
 * Mobile stand-in for the "shared" badge: shows who is online while the live
 * connection is up, and turns into a reconnecting / tap-to-reconnect indicator
 * when it is not. Falls back to `fallback` outside shared workspaces or when no
 * SignalR provider is mounted.
 *
 * Other badge props (e.g. a `Group`'s position markers) reach whichever badge
 * is shown, the fallback included, so it can be attached to the next badge.
 */
export function WorkspaceLiveStatusIcon({
	workspace,
	fallback,
	...rest
}: {
	workspace: Workspace;
	fallback: ReactElement<BadgeProps>;
} & BadgeProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].common.nav;
	const signalR = useContext(SignalRContext);
	const count = useWorkspacePresenceCount(workspace.id);

	if (!isSharedWorkspace(workspace.publicity) || !signalR?.workspaceId) {
		return cloneElement(fallback, rest);
	}

	const { status, reconnect } = signalR;

	if (status === HubConnectionState.Disconnected) {
		const label = `${t.connectionLost}. ${t.connectionReconnect}`;
		return (
			<Badge
				asChild
				variant="subtle"
				colorPalette="red"
				size="xs"
				flexShrink={0}
				cursor="pointer"
				{...rest}
			>
				{/* biome-ignore lint/a11y/useSemanticElements: this sits inside the workspace menu's trigger button, and a <button> cannot nest in one. Moving it out of the trigger is the real fix. */}
				<span
					role="button"
					tabIndex={0}
					aria-label={label}
					title={label}
					onPointerDown={swallow}
					onClick={(event) => {
						swallow(event);
						void reconnect();
					}}
					onKeyDown={(event) => {
						if (event.key !== "Enter" && event.key !== " ") return;
						event.preventDefault();
						swallow(event);
						void reconnect();
					}}
				>
					<Icon mx="-0.5" size="sm" color="inherit">
						<WifiOff />
					</Icon>
				</span>
			</Badge>
		);
	}

	if (status !== HubConnectionState.Connected) {
		return (
			<Badge
				variant="subtle"
				colorPalette="orange"
				size="xs"
				flexShrink={0}
				role="status"
				aria-label={t.connectionReconnecting}
				title={t.connectionReconnecting}
				animationName="pulse"
				animationDuration="1.5s"
				animationIterationCount="infinite"
				{...rest}
			>
				<Icon mx="-0.5" size="sm" color="inherit">
					<Wifi />
				</Icon>
			</Badge>
		);
	}

	const label =
		count === null
			? undefined
			: t.presenceOnlineAria.replace("{{count}}", String(count));

	return (
		<Badge
			variant="subtle"
			colorPalette="cyan"
			size="xs"
			flexShrink={0}
			role="status"
			aria-label={label}
			title={label}
			{...rest}
		>
			<Icon mx="-0.5" size="sm" color="inherit">
				<Users />
			</Icon>
			{count !== null && (
				<Text ml="1" fontSize="xs" fontWeight="semibold" lineHeight="1">
					{count}
				</Text>
			)}
		</Badge>
	);
}
