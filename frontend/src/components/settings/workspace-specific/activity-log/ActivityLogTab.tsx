import {
	Button,
	Field,
	NativeSelect,
	Stack,
	Table,
	Text,
} from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useState } from "react";
import { SettingsWorkspacePage } from "@/components/settings/SettingsWorkspacePage";
import { SharedWorkspaceRequiredCta } from "@/components/settings/SharedWorkspaceRequiredCta";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import { ConfirmAttributeDialog } from "@/components/ui/workspace/ConfirmAttributeDialog";
import type { Locale } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import type { WorkspacePermission } from "@/lib/types/workspaceAccess";
import type {
	WorkspaceLogEntry,
	WorkspaceLogPerson,
} from "@/lib/types/workspaceLogs";
import type { LogRetentionDays } from "@/lib/types/workspaceSettings";
import { LOG_RETENTION_OPTIONS } from "@/lib/types/workspaceSettings";
import { useSelectedWorkspace } from "@/lib/workspace/selectedWorkspace";
import {
	canViewWorkspaceLogs,
	isWorkspaceAccountOwner,
} from "@/lib/workspaceAccess";
import { workspaceSettingsQuery } from "@/queries";
import { useWorkspaceUserAccess } from "@/utils/hooks/useWorkspaceUserAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { ActivityLoggedNotice } from "./ActivityLoggedNotice";
import { useLogRetentionMutation, useWorkspaceLogs } from "./useWorkspaceLogs";

export function ActivityLogTab() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.activityLog;
	const permissionLabels =
		translations[locale].settings.workspaceAccess.permissions;
	const { appearance } = translations[locale].settings.workspace.manager;
	const workspace = useSelectedWorkspace();
	const { permission, isShared } = useWorkspaceUserAccess(
		workspace ?? undefined,
	);
	const isOwner = isWorkspaceAccountOwner(workspace);
	const canView = canViewWorkspaceLogs(isShared, permission);

	const settings = useQuery(workspaceSettingsQuery(workspace?.id, isShared));
	const retention = settings.data?.logRetentionDays ?? 0;
	const logs = useWorkspaceLogs(workspace?.id, canView && retention > 0);

	const [pending, setPending] = useState<LogRetentionDays | null>(null);
	const mutation = useLogRetentionMutation(workspace?.id, {
		onSuccess: () => successToast(t.saved),
		onError: () => errorToast(t.saveFailed, undefined, locale),
	});

	const changeRetention = (days: LogRetentionDays) => {
		// Turning it off, or shortening it, deletes entries: confirm first.
		if (days === 0 || (retention > 0 && days < retention)) setPending(days);
		else mutation.mutate(days);
	};

	if (!isShared) {
		return (
			<SharedWorkspaceRequiredCta
				title={t.title}
				description={t.description}
				featureKey="activityLog"
			/>
		);
	}

	const entries = logs.data?.pages.flatMap((page) => page.items) ?? [];

	return (
		<SettingsWorkspacePage title={t.title} description={t.description}>
			<Stack gap="4">
				<ActivityLoggedNotice />
				{!canView ? (
					<Text color="fg.muted" fontSize="sm">
						{t.adminOnly}
					</Text>
				) : (
					<>
						<Field.Root w={{ base: "full", sm: "56" }}>
							<Field.Label>{t.retentionLabel}</Field.Label>
							{isOwner ? (
								<NativeSelect.Root size="sm" disabled={mutation.isPending}>
									<NativeSelect.Field
										value={retention}
										onChange={(event) =>
											changeRetention(
												Number(event.currentTarget.value) as LogRetentionDays,
											)
										}
									>
										{LOG_RETENTION_OPTIONS.map((days) => (
											<option key={days} value={days}>
												{t.retention(days)}
											</option>
										))}
									</NativeSelect.Field>
									<NativeSelect.Indicator />
								</NativeSelect.Root>
							) : (
								<Text fontSize="sm">{t.retention(retention)}</Text>
							)}
						</Field.Root>

						{retention === 0 ? (
							<Text color="fg.muted" fontSize="sm">
								{t.loggingOff}
							</Text>
						) : logs.isError ? (
							<Text color="fg.muted" fontSize="sm">
								{t.loadFailed}
							</Text>
						) : logs.isPending ? (
							<Text color="fg.muted" fontSize="sm">
								{t.loading}
							</Text>
						) : entries.length === 0 ? (
							<Text color="fg.muted" fontSize="sm">
								{t.empty(retention)}
							</Text>
						) : (
							<Table.ScrollArea w="full" maxW="100%">
								<Table.Root size="sm" variant="outline" rounded="sm">
									<Table.Header>
										<Table.Row>
											<Table.ColumnHeader>{t.columns.time}</Table.ColumnHeader>
											<Table.ColumnHeader>{t.columns.actor}</Table.ColumnHeader>
											<Table.ColumnHeader>
												{t.columns.action}
											</Table.ColumnHeader>
											<Table.ColumnHeader>
												{t.columns.details}
											</Table.ColumnHeader>
										</Table.Row>
									</Table.Header>
									<Table.Body>
										{entries.map((entry) => (
											<Table.Row key={entry.id}>
												<Table.Cell whiteSpace="nowrap" color="fg.muted">
													{formatLoggedAt(entry.createdAt, locale)}
												</Table.Cell>
												<Table.Cell>
													{personLabel(entry.actor, t.formerMember)}
												</Table.Cell>
												<Table.Cell>{t.actions[entry.action]}</Table.Cell>
												<Table.Cell color="fg.muted">
													{logEntryDetails(entry, {
														formerMember: t.formerMember,
														icon: appearance.iconLabel,
														color: appearance.colorLabel,
														unassigned:
															translations[locale].item.assignee.unassigned,
														permissions: permissionLabels,
													})}
												</Table.Cell>
											</Table.Row>
										))}
									</Table.Body>
								</Table.Root>
							</Table.ScrollArea>
						)}

						{logs.hasNextPage ? (
							<Button
								size="sm"
								variant="outline"
								alignSelf="start"
								loading={logs.isFetchingNextPage}
								onClick={() => void logs.fetchNextPage()}
							>
								{t.loadMore}
							</Button>
						) : null}
					</>
				)}
			</Stack>

			<ConfirmAttributeDialog
				open={pending !== null}
				title={t.confirmTitle}
				body={pending === 0 ? t.confirmOff : t.confirmShorter(pending ?? 0)}
				confirmLabel={t.confirm}
				cancelLabel={t.cancel}
				intent="destructive"
				isPending={mutation.isPending}
				onClose={() => setPending(null)}
				onConfirm={() => {
					if (pending === null) return;
					mutation.mutate(pending, { onSettled: () => setPending(null) });
				}}
			/>
		</SettingsWorkspacePage>
	);
}

function formatLoggedAt(iso: string, locale: Locale) {
	return new Intl.DateTimeFormat(locale === "no" ? "nb-NO" : "en-GB", {
		dateStyle: "medium",
		timeStyle: "short",
	}).format(new Date(iso));
}

/**
 * A null userId means the person left the workspace or deleted their account.
 * A current member without a profile name falls back to their id, like an
 * assignee does.
 */
function personLabel(person: WorkspaceLogPerson, formerMember: string) {
	return person.displayName ?? person.userId ?? formerMember;
}

/** A one-line summary: who or what the entry is about and what changed. */
function logEntryDetails(
	{ payload, subject }: WorkspaceLogEntry,
	labels: {
		formerMember: string;
		icon: string;
		color: string;
		unassigned: string;
		permissions: Record<WorkspacePermission, string>;
	},
): string {
	const parts: Array<string> = [];
	const permission = (value: WorkspacePermission | null) =>
		value ? labels.permissions[value] : null;
	if (subject) parts.push(personLabel(subject, labels.formerMember));
	if (payload.permission) {
		parts.push(
			payload.permission
				.map(permission)
				.filter((label) => label !== null)
				.join(" → "),
		);
	}
	if (payload.defaultPermission) {
		parts.push(labels.permissions[payload.defaultPermission]);
	}
	const renamed = payload.changes?.name;
	if (renamed && !payload.name) parts.push(`${renamed[0]} → ${renamed[1]}`);
	// The entry is about the workspace itself when the payload has no name.
	if (!payload.name) {
		if (payload.changes?.iconChanged) parts.push(labels.icon);
		if (payload.changes?.colorChanged) parts.push(labels.color);
	}
	if (payload.name) parts.push(payload.name);
	if (payload.names?.length) {
		const total = payload.count ?? payload.itemCount ?? payload.names.length;
		const more = total - payload.names.length;
		parts.push(payload.names.join(", ") + (more > 0 ? ` +${more}` : ""));
	}
	if (payload.fromBoard && payload.toBoard) {
		parts.push(`${payload.fromBoard} → ${payload.toBoard}`);
	} else if (payload.toBoard) {
		parts.push(`→ ${payload.toBoard}`);
	} else if (payload.boardName) {
		parts.push(payload.boardName);
	}
	if (payload.categoryName) parts.push(payload.categoryName);
	if (payload.priority) parts.push(payload.priority);
	const assignee = payload.changes?.assignee;
	if (assignee) {
		const label = (person: WorkspaceLogPerson | null) =>
			person ? personLabel(person, labels.formerMember) : labels.unassigned;
		parts.push(`${label(assignee[0])} → ${label(assignee[1])}`);
	}
	if (payload.fromDays != null && payload.toDays != null) {
		parts.push(`${payload.fromDays} → ${payload.toDays}`);
	}
	return parts.join(" · ");
}
