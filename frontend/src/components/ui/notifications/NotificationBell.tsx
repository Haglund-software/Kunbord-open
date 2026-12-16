import {
	Box,
	Button,
	Circle,
	Drawer,
	Flex,
	Float,
	HStack,
	IconButton,
	Menu,
	Portal,
	Text,
} from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { Bell, BellRing, X } from "lucide-react";
import type { Locale } from "@/i18n/translations";
import { translations } from "@/i18n/translations";
import type { AppNotification } from "@/lib/types/notification";
import type { WorkspacePermission } from "@/lib/types/workspaceAccess";
import { WorkspacePermissions } from "@/lib/types/workspaceAccess";
import { userInfoQuery } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { useNotificationMutation, useNotifications } from "./useNotifications";

const READ_ALL = "read-all";

/**
 * Header bell: unread badge, and the newest notifications in a menu. On
 * mobile they open in a bottom drawer instead, with larger touch targets.
 */
export function NotificationBell({ isMobile = false }: { isMobile?: boolean }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].notifications;
	// isLoading, not isPending: a disabled query (no user yet) is pending forever.
	const { data, isLoading, isError } = useNotifications();
	const { mutate } = useNotificationMutation();

	const unread = data?.unreadCount ?? 0;
	const items = data?.items ?? [];

	const markRead = (id: string) => {
		if (items.some((n) => n.id === id && !n.isRead))
			mutate({ type: "read", id });
	};

	const trigger = (
		<IconButton
			variant="ghost"
			size={isMobile ? "md" : "sm"}
			position="relative"
			aria-label={unread > 0 ? t.bellAriaLabelUnread(unread) : t.bellAriaLabel}
		>
			{unread > 0 ? <BellRing /> : <Bell />}
			{unread > 0 && (
				<Float
					fontVariantNumeric="tabular-nums"
					fontSize="2xs"
					placement="top-end"
					offset={isMobile ? "2" : "1.5"}
				>
					<Circle ms="2" size="4" bg="red/70" color="fg">
						{unread > 99 ? "99+" : unread}
					</Circle>
				</Float>
			)}
		</IconButton>
	);

	const list = (
		<NotificationItems
			items={items}
			isLoading={isLoading}
			isError={isError}
			locale={locale}
			isMobile={isMobile}
			onRead={markRead}
			onHide={(id) => mutate({ type: "hide", id })}
		/>
	);

	if (isMobile) {
		return (
			<Drawer.Root lazyMount placement="bottom">
				<Drawer.Trigger asChild>{trigger}</Drawer.Trigger>
				<Portal>
					<Drawer.Backdrop />
					<Drawer.Positioner>
						<Drawer.Content roundedTop="l3" maxH="85dvh">
							<Drawer.Header
								borderBottomWidth="thin"
								py="3"
								px="4"
								display="flex"
								alignItems="center"
								justifyContent="space-between"
								gap="2"
							>
								<Drawer.Title textStyle="md">{t.title}</Drawer.Title>
								<HStack gap="1">
									{unread > 0 && (
										<Button
											variant="ghost"
											size="sm"
											onClick={() => mutate({ type: "readAll" })}
										>
											{t.markAllRead}
										</Button>
									)}
									<Drawer.CloseTrigger asChild position="static">
										<IconButton variant="ghost" size="sm" aria-label={t.close}>
											<X />
										</IconButton>
									</Drawer.CloseTrigger>
								</HStack>
							</Drawer.Header>
							<Drawer.Body
								p="0"
								pb="env(safe-area-inset-bottom, 0px)"
								overflowY="auto"
							>
								{list}
							</Drawer.Body>
						</Drawer.Content>
					</Drawer.Positioner>
				</Portal>
			</Drawer.Root>
		);
	}

	return (
		<Menu.Root
			lazyMount
			positioning={{ placement: "bottom-end" }}
			onSelect={({ value }) => {
				if (value === READ_ALL) mutate({ type: "readAll" });
				else markRead(value);
			}}
		>
			<Menu.Trigger asChild>{trigger}</Menu.Trigger>
			<Portal>
				<Menu.Positioner>
					<Menu.Content w="sm" maxW="calc(100vw - 2rem)" p="0">
						<Text
							px="3"
							py="2"
							fontWeight="semibold"
							textStyle="sm"
							borderBottomWidth="thin"
						>
							{t.title}
						</Text>
						<Box maxH="96" overflowY="auto">
							{list}
						</Box>
						{unread > 0 && (
							<>
								<Menu.Separator my="0" />
								<Menu.Item
									value={READ_ALL}
									closeOnSelect={false}
									justifyContent="center"
									textStyle="sm"
									rounded="none"
									py="2"
									cursor="pointer"
								>
									{t.markAllRead}
								</Menu.Item>
							</>
						)}
					</Menu.Content>
				</Menu.Positioner>
			</Portal>
		</Menu.Root>
	);
}

function NotificationItems({
	items,
	isLoading,
	isError,
	locale,
	isMobile,
	onRead,
	onHide,
}: {
	items: Array<AppNotification>;
	isLoading: boolean;
	isError: boolean;
	locale: Locale;
	isMobile: boolean;
	onRead: (id: string) => void;
	onHide: (id: string) => void;
}) {
	const t = translations[locale].notifications;
	if (isLoading)
		return <EmptyText>{translations[locale].common.loading}</EmptyText>;
	if (isError && items.length === 0)
		return <EmptyText>{t.loadError}</EmptyText>;
	if (items.length === 0) return <EmptyText>{t.empty}</EmptyText>;

	return items.map((notification) => (
		<NotificationRow
			key={notification.id}
			notification={notification}
			locale={locale}
			isMobile={isMobile}
			onRead={() => onRead(notification.id)}
			onHide={() => onHide(notification.id)}
		/>
	));
}

function EmptyText({ children }: { children: string }) {
	return (
		<Text px="3" py="6" textAlign="center" textStyle="sm" color="fg.muted">
			{children}
		</Text>
	);
}

function NotificationRow({
	notification,
	locale,
	isMobile,
	onRead,
	onHide,
}: {
	notification: AppNotification;
	locale: Locale;
	isMobile: boolean;
	onRead: () => void;
	onHide: () => void;
}) {
	const t = translations[locale].notifications;
	const actor = useActorName(notification.actorUserId) ?? t.someone;
	const detail = notificationDetail(notification, locale);
	const time = formatNotificationTime(notification.createdAt, locale);

	const content = (
		<>
			<Box
				flex="none"
				boxSize="2"
				mt="1.5"
				rounded="full"
				colorPalette="blue"
				bg={notification.isRead ? "transparent" : "colorPalette.solid"}
			/>
			<Flex direction="column" flex="1" minW="0" gap="0.5">
				<Text
					textStyle="sm"
					fontWeight={notification.isRead ? "normal" : "medium"}
					lineClamp={2}
				>
					{notificationMessage(notification, actor, locale)}
				</Text>
				<Text textStyle="xs" color="fg.muted" truncate>
					{detail ? `${detail} · ${time}` : time}
				</Text>
			</Flex>
			<IconButton
				flex="none"
				size={isMobile ? "xs" : "2xs"}
				variant="ghost"
				aria-label={t.hide}
				title={t.hide}
				onClick={(event) => {
					// Keep the row's own click (mark as read) from firing as well.
					event.stopPropagation();
					onHide();
				}}
			>
				<X />
			</IconButton>
		</>
	);

	if (isMobile) {
		// Not a <button>: it holds the hide button, and buttons can't nest.
		return (
			<Flex
				role="button"
				tabIndex={0}
				onClick={onRead}
				onKeyDown={(event) => {
					if (event.target !== event.currentTarget) return;
					if (event.key === "Enter" || event.key === " ") {
						event.preventDefault();
						onRead();
					}
				}}
				alignItems="flex-start"
				gap="3"
				px="4"
				py="3"
				cursor="pointer"
				_notLast={{ borderBottomWidth: "thin" }}
				_active={{ bg: "bg.muted" }}
				_focusVisible={{
					outline: "2px solid",
					outlineColor: "border.inverted",
					outlineOffset: "-2px",
				}}
				css={{ WebkitTapHighlightColor: "transparent" }}
			>
				{content}
			</Flex>
		);
	}

	return (
		<Menu.Item
			value={notification.id}
			closeOnSelect={false}
			alignItems="flex-start"
			gap="3"
			px="3"
			py="2.5"
			rounded="none"
			cursor="pointer"
		>
			{content}
		</Menu.Item>
	);
}

/** Names are resolved when shown, never stored on the notification. */
function useActorName(actorUserId: string | null) {
	const { data } = useQuery(
		userInfoQuery(!!actorUserId, actorUserId ?? undefined),
	);
	if (!actorUserId || !data) return null;
	return data.username;
}

function notificationMessage(
	{ kind, data }: AppNotification,
	actor: string,
	locale: Locale,
) {
	const t = translations[locale].notifications;
	const workspace = data?.workspaceName ?? t.aWorkspace;
	switch (kind) {
		case "ItemAssigned":
			return data?.itemName
				? t.messages.itemAssigned(actor, data.itemName)
				: t.messages.fallback;
		case "PermissionChanged":
			return t.messages.permissionChanged(actor, workspace);
		case "WorkspaceLoggingEnabled":
			return t.messages.loggingEnabled(actor, workspace);
		case "WorkspaceLoggingDisabled":
			return t.messages.loggingDisabled(actor, workspace);
		case "WorkspaceLogRetentionChanged":
			return t.messages.retentionChanged(actor, workspace);
		default:
			return t.messages.fallback;
	}
}

/** Second line: where it happened, or what changed. */
function notificationDetail({ kind, data }: AppNotification, locale: Locale) {
	if (!data) return null;
	const details = translations[locale].notifications.details;
	const fromDays = Number(data.from);
	const toDays = Number(data.to);
	if (kind === "WorkspaceLoggingEnabled" && toDays > 0) {
		return details.retentionDays(toDays);
	}
	if (kind === "WorkspaceLoggingDisabled") return details.loggingDisabled;
	if (kind === "WorkspaceLogRetentionChanged" && fromDays > 0 && toDays > 0) {
		return details.retentionChange(fromDays, toDays);
	}
	if (kind === "PermissionChanged" && (data.from || data.to)) {
		return [data.from, data.to]
			.map((value) => (value ? permissionLabel(value, locale) : "–"))
			.join(" → ");
	}
	if (kind === "ItemAssigned") {
		return [data.workspaceName, data.boardName].filter(Boolean).join(" / ");
	}
	return null;
}

function permissionLabel(value: string, locale: Locale) {
	const key = value.toLowerCase();
	return WorkspacePermissions.includes(key as WorkspacePermission)
		? translations[locale].settings.workspaceAccess.permissions[
				key as WorkspacePermission
			]
		: value;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function formatNotificationTime(iso: string, locale: Locale) {
	const intlLocale = locale === "no" ? "nb-NO" : "en-GB";
	const seconds = (Date.now() - new Date(iso).getTime()) / 1000;
	if (seconds < MINUTE) return translations[locale].notifications.justNow;

	const relative = new Intl.RelativeTimeFormat(intlLocale, { numeric: "auto" });
	if (seconds < HOUR)
		return relative.format(-Math.floor(seconds / MINUTE), "minute");
	if (seconds < DAY)
		return relative.format(-Math.floor(seconds / HOUR), "hour");
	if (seconds < 7 * DAY)
		return relative.format(-Math.floor(seconds / DAY), "day");
	return new Intl.DateTimeFormat(intlLocale, { dateStyle: "medium" }).format(
		new Date(iso),
	);
}
