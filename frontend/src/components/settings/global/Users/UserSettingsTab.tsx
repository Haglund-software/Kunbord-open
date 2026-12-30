import { Button, HStack, Stack, Table, Text, VStack } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import type { InstanceRole } from "@/api/auth";
import { SettingsWorkspacePage } from "@/components/settings/SettingsWorkspacePage";
import {
	stickyColumn,
	UserIdentityCells,
} from "@/components/settings/UserIdentityCells";
import { PreferenceCard } from "@/components/settings/UserPreferences";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import type { InstanceUser } from "@/lib/types/userInfo";
import { resolveUserDisplayName } from "@/lib/userDisplay";
import { allUsersQuery, instancePermissionsQuery } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { InstancePermissionCells } from "./InstancePermissionCells";
import { InstanceRoleBadge } from "./InstanceRoleBadge";
import { InstanceRoleSelector } from "./InstanceRoleSelector";

const ROLES: ReadonlyArray<InstanceRole> = ["Member", "Admin", "Owner"];

/**
 * Everyone with an account on this Kunbord and their role on it. The Owner and Admins also decide here what each
 * person may do, and the Owner who is an Admin. Who can open a workspace is on its Members page.
 */
export function UserSettingsTab() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.users;
	const users = useQuery(allUsersQuery);

	return (
		<SettingsWorkspacePage title={t.title} description={t.description}>
			{/* Data first, so a failed refetch keeps the list on screen. */}
			{users.data ? (
				<VStack align="stretch" gap="4">
					<RolesCard />
					<UsersCard users={users.data} />
				</VStack>
			) : users.isPending ? (
				<SimpleLoader text={t.loading} />
			) : (
				<LoadFailed
					message={t.loadFailed}
					isRetrying={users.isFetching}
					onRetry={() => void users.refetch()}
				/>
			)}
		</SettingsWorkspacePage>
	);
}

function LoadFailed({
	message,
	isRetrying,
	onRetry,
}: {
	message: string;
	isRetrying: boolean;
	onRetry: () => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.users;

	return (
		<Stack gap="3" align="start" role="alert">
			<Text fontSize="sm" color="fg.muted">
				{message}
			</Text>
			<Button
				size="sm"
				variant="outline"
				loading={isRetrying}
				onClick={onRetry}
			>
				{t.tryAgain}
			</Button>
		</Stack>
	);
}

function RolesCard() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.users;

	return (
		<PreferenceCard title={t.rolesTitle}>
			<VStack align="stretch" gap={3}>
				{ROLES.map((role) => (
					<HStack key={role} align="start" gap={3}>
						<InstanceRoleBadge role={role} />
						<Text fontSize="sm" color="fg.muted">
							{t.roleDescriptions[role]}
						</Text>
					</HStack>
				))}
			</VStack>
		</PreferenceCard>
	);
}

function UsersCard({ users }: { users: Array<InstanceUser> }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.users;
	const { userId: currentUserId, session } = useAuth();
	const isOwner = session?.role === "Owner";
	const canManage = isOwner || session?.role === "Admin";
	const permissions = useQuery(instancePermissionsQuery(canManage));
	// Without them the list still shows, as everyone else sees it.
	const permissionsFailed = permissions.isError && !permissions.data;
	const showPermissions = canManage && !permissionsFailed;
	const permissionsByUser = new Map(
		permissions.data?.map((entry) => [entry.userId, entry]),
	);

	return (
		<PreferenceCard title={t.listTitle}>
			<Stack gap="3">
				{showPermissions ? (
					<Text fontSize="sm" color="fg.muted">
						{t.permissionsExplainer}
					</Text>
				) : null}
				{showPermissions && session?.aiEnabled === false ? (
					<Text fontSize="sm" role="status">
						{t.permissionsAiOff}
					</Text>
				) : null}
				{canManage && permissionsFailed ? (
					<LoadFailed
						message={t.permissionsLoadFailed}
						isRetrying={permissions.isFetching}
						onRetry={() => void permissions.refetch()}
					/>
				) : null}
				{/* Focusable, so the keyboard can scroll it where the columns don't fit. */}
				<Table.ScrollArea
					w="full"
					maxW="100%"
					role="region"
					aria-label={t.listTitle}
					tabIndex={0}
				>
					<Table.Root rounded="sm" variant="outline" size="sm" w="full">
						<Table.Header>
							<Table.Row bg="bg.muted">
								<Table.ColumnHeader w="12" />
								<Table.ColumnHeader css={stickyColumn}>
									{t.table.name}
								</Table.ColumnHeader>
								<Table.ColumnHeader>{t.table.role}</Table.ColumnHeader>
								{showPermissions ? (
									<>
										<Table.ColumnHeader>{t.table.ai}</Table.ColumnHeader>
										<Table.ColumnHeader whiteSpace="normal" minW="32">
											{t.table.createWorkspaces}
										</Table.ColumnHeader>
									</>
								) : null}
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{users.map((user) => {
								const name = resolveUserDisplayName(user);
								return (
									// The card's background, for the name to cover what scrolls under it.
									<Table.Row key={user.id} bg="bg.panel">
										<UserIdentityCells
											name={name}
											hexCode={user.avatarColor?.hexCode}
											isActiveUser={user.id === currentUserId}
											// Leaves room on a phone for the role, or for both switches.
											nameMaxW={{
												base: showPermissions ? "7rem" : "9rem",
												md: "16rem",
											}}
											stickyName
										/>
										<Table.Cell>
											{isOwner && user.role !== "Owner" ? (
												<InstanceRoleSelector
													userId={user.id}
													name={name}
													savedRole={user.role}
												/>
											) : (
												<InstanceRoleBadge role={user.role} />
											)}
										</Table.Cell>
										{showPermissions ? (
											<InstancePermissionCells
												name={name}
												permissions={permissionsByUser.get(user.id)}
												isLoading={permissions.isFetching}
											/>
										) : null}
									</Table.Row>
								);
							})}
						</Table.Body>
					</Table.Root>
				</Table.ScrollArea>
			</Stack>
		</PreferenceCard>
	);
}
