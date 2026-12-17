import { Button, HStack, Stack, Table, Text, VStack } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import type { InstanceRole } from "@/api/auth";
import { SettingsWorkspacePage } from "@/components/settings/SettingsWorkspacePage";
import { UserIdentityCells } from "@/components/settings/UserIdentityCells";
import { PreferenceCard } from "@/components/settings/UserPreferences";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import type { InstanceUser } from "@/lib/types/userInfo";
import { resolveUserDisplayName } from "@/lib/userDisplay";
import { allUsersQuery } from "@/queries";
import { useCurrentUserId } from "@/utils/hooks/useCurrentUserId";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { InstanceRoleBadge } from "./InstanceRoleBadge";

const ROLES: ReadonlyArray<InstanceRole> = ["Member", "Owner"];

/** Everyone with an account on this Kunbord and their role on it. Who can open a workspace is on its Members page. */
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
        <Stack gap="3" align="start" role="alert">
          <Text fontSize="sm" color="fg.muted">
            {t.loadFailed}
          </Text>
          <Button
            size="sm"
            variant="outline"
            loading={users.isFetching}
            onClick={() => void users.refetch()}
          >
            {t.tryAgain}
          </Button>
        </Stack>
      )}
    </SettingsWorkspacePage>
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
  const { userId: currentUserId } = useCurrentUserId();

  return (
    <PreferenceCard title={t.listTitle}>
      <Table.ScrollArea w="full" maxW="100%">
        <Table.Root rounded="sm" variant="outline" size="sm" w="full">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader w="12" />
              <Table.ColumnHeader>{t.table.name}</Table.ColumnHeader>
              <Table.ColumnHeader>{t.table.role}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {users.map((user) => (
              <Table.Row key={user.id}>
                <UserIdentityCells
                  name={resolveUserDisplayName(user)}
                  hexCode={user.avatarColor?.hexCode}
                  isActiveUser={user.id === currentUserId}
                  // Leaves room for the role on a phone.
                  nameMaxW={{ base: "9rem", md: "16rem" }}
                />
                <Table.Cell>
                  <InstanceRoleBadge role={user.role} />
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </Table.ScrollArea>
    </PreferenceCard>
  );
}
