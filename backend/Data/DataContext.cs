using System.Linq.Expressions;
using backend.Authorization;
using backend.Models;
using backend.Services;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace backend.Data;

public class DataContext : IdentityDbContext<User, IdentityRole<Guid>, Guid>, IDataProtectionKeyContext
{
    /// <summary>Rejects a readable email on an account.</summary>
    public const string EmailEncryptedConstraint = "CK_AspNetUsers_Email_Encrypted";

    public DataContext(DbContextOptions options) : base(options)
    {
    }

    /// <summary>The keys behind sign-in cookies and reset links, encrypted with the master key (see DataProtectionSetup).</summary>
    public DbSet<DataProtectionKey> DataProtectionKeys { get; set; }

    public DbSet<Item> Items { get; set; }
    public DbSet<Board> Boards { get; set; }
    public DbSet<Workspace> Workspaces { get; set; }
    public DbSet<Color> Colors { get; set; }
    public DbSet<WorkspaceSettings> WorkspaceSettings { get; set; }
    public DbSet<Category> Categories { get; set; }
    public DbSet<UserPreferences> UserPreferences { get; set; }
    public DbSet<UserWorkspaceSettings> UserWorkspaceSettings { get; set; }
    public DbSet<WorkspaceAccess> WorkspaceAccesses { get; set; }
    public DbSet<WorkspaceInvite> WorkspaceInvites { get; set; }
    public DbSet<WorkspaceArchive> WorkspaceArchives { get; set; }
    public DbSet<ArchivedItem> ArchivedItems { get; set; }
    public DbSet<WorkspaceLog> WorkspaceLogs { get; set; }
    public DbSet<Notification> Notifications { get; set; }
    public DbSet<AiUsageCounter> AiUsageCounters { get; set; }
    public DbSet<AiTokenAllocation> AiTokenAllocations { get; set; }
    public DbSet<JobRun> JobRuns { get; set; }
    public DbSet<PendingEmail> PendingEmails { get; set; }
    public DbSet<InstanceSettings> InstanceSettings { get; set; }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        // The sign-in tables (AspNetUsers, AspNetRoles, ...) and their keys.
        base.OnModelCreating(modelBuilder);

        // ---------- Colors (seed data) -------------

        modelBuilder.Entity<Color>().HasData(DefaultColors.All);

        // ---------- Users -------------

        modelBuilder.Entity<User>()
            .Property(u => u.CreatedAt)
            .HasDefaultValueSql("now()");

        // Defaults in the database too, so an insert that doesn't name the columns, such as one from the release before
        // them, still works.
        modelBuilder.Entity<User>()
            .Property(u => u.CanUseAi)
            .HasDefaultValue(false);

        modelBuilder.Entity<User>()
            .Property(u => u.CanCreateWorkspaces)
            .HasDefaultValue(true);

        // ---------- User profile (columns on the user row) -------------

        modelBuilder.Entity<User>()
            .HasIndex(u => u.DisplayNameHash)
            .IsUnique();

        // Ciphertext is longer than the address it holds, so Identity's 256 characters are not enough.
        modelBuilder.Entity<User>()
            .Property(u => u.Email)
            .HasMaxLength(-1);

        // Holds a hash of the email (EncryptedUserStore). Identity's own index is not unique.
        modelBuilder.Entity<User>()
            .HasIndex(u => u.NormalizedEmail)
            .HasDatabaseName("EmailIndex")
            .IsUnique();

        // Also rejects an account saved without a profile: an unset key or hash is empty, and an unset name is "".
        modelBuilder.Entity<User>()
            .ToTable(t =>
            {
                t.HasCheckConstraint(
                    "CK_AspNetUsers_DataKey_WrappedLength",
                    $"octet_length(\"DataKey\") = {CryptoService.WrappedKeySize}");
                t.HasCheckConstraint(
                    "CK_AspNetUsers_DisplayNameHash_Length",
                    $"octet_length(\"DisplayNameHash\") = {CryptoService.UsernameHashSize}");
                t.HasCheckConstraint(
                    "CK_AspNetUsers_DisplayName_NotEmpty",
                    "\"DisplayName\" <> ''");
                // Every email has an @, and neither base64 nor an id does: no address is ever stored readable.
                t.HasCheckConstraint(
                    EmailEncryptedConstraint,
                    "strpos(\"Email\", '@') = 0 AND strpos(\"NormalizedEmail\", '@') = 0 "
                    + "AND strpos(\"UserName\", '@') = 0 AND strpos(\"NormalizedUserName\", '@') = 0");
            });

        modelBuilder.Entity<User>()
            .HasOne(u => u.AvatarColor)
            .WithMany(c => c.AvatarUsers)
            .HasForeignKey(u => u.AvatarColorId)
            .OnDelete(DeleteBehavior.SetNull);

        // ---------- Instance roles -------------

        modelBuilder.Entity<IdentityRole<Guid>>().HasData(InstanceRoles.All);

        // At most one Owner, enforced by the database: two people registering at the same moment cannot both get
        // the role. Identity's own index on RoleId stays for lookups.
        modelBuilder.Entity<IdentityUserRole<Guid>>()
            .HasIndex(r => r.RoleId, "IX_AspNetUserRoles_SingleOwner")
            .IsUnique()
            .HasFilter($"\"RoleId\" = '{InstanceRoles.OwnerId}'");

        // One role per account. Identity's own key would allow several.
        modelBuilder.Entity<IdentityUserRole<Guid>>()
            .HasIndex(r => r.UserId)
            .IsUnique();

        // ---------- Instance settings -------------

        modelBuilder.Entity<InstanceSettings>()
            .Property(s => s.Id)
            .ValueGeneratedNever();

        modelBuilder.Entity<InstanceSettings>()
            .ToTable(t => t.HasCheckConstraint(
                "CK_InstanceSettings_SingleRow",
                $"\"Id\" = {Models.InstanceSettings.SingleId}"));

        modelBuilder.Entity<InstanceSettings>()
            .HasData(new InstanceSettings());

        // ---------- Workspace config -------------

        modelBuilder.Entity<Workspace>()
            .HasIndex(i => i.OwnerId);

        // Restrict: an account's workspaces are deleted on purpose (UserQuery), never as a side effect. NOT VALID in a
        // database that already had a workspace without an owner when AddUserReferences added the key.
        // The owner is also a member: see WorkspaceOwnerConstraint, a key that can't be in this model.
        modelBuilder.Entity<Workspace>()
            .HasOne<User>()
            .WithMany()
            .HasForeignKey(w => w.OwnerId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<Workspace>()
            .HasMany(w => w.Boards)
            .WithOne(b => b.Workspace)
            .HasForeignKey(b => b.WorkspaceId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Workspace>()
            .HasOne(w => w.Settings)
            .WithOne(s => s.Workspace)
            .HasForeignKey<WorkspaceSettings>(s => s.WorkspaceId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Workspace>()
            .Property(e => e.CreatedAt)
            .HasDefaultValueSql("now()");

        modelBuilder.Entity<Workspace>()
            .Property(e => e.UpdatedAt)
            .HasDefaultValueSql("now()");

        modelBuilder.Entity<Workspace>()
            .Property(w => w.Publicity)
            .HasDefaultValue(WorkspacePublicity.Private);

        AllowOnlyDefinedValues(modelBuilder.Entity<Workspace>(), w => w.Publicity);
        AllowOnlyDefinedValues(modelBuilder.Entity<Workspace>(), w => w.Icon);

        modelBuilder.Entity<Workspace>()
            .HasOne(w => w.Color)
            .WithMany(c => c.Workspaces)
            .HasForeignKey(w => w.ColorId)
            .OnDelete(DeleteBehavior.SetNull);

        // Rejects anything but a wrapped data key, such as an old 32-byte salt or an unset (empty) key.
        modelBuilder.Entity<Workspace>()
            .ToTable(t => t.HasCheckConstraint(
                "CK_Workspaces_DataKey_WrappedLength",
                $"octet_length(\"DataKey\") = {CryptoService.WrappedKeySize}"));

        modelBuilder.Entity<WorkspaceAccess>()
            .HasKey(wa => new { wa.UserId, wa.WorkspaceId });

        modelBuilder.Entity<WorkspaceAccess>()
            .HasOne(wa => wa.Workspace)
            .WithMany(w => w.WorkspaceAccess)
            .HasForeignKey(wa => wa.WorkspaceId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<WorkspaceAccess>()
            .HasOne<User>()
            .WithMany()
            .HasForeignKey(wa => wa.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        // The primary key (UserId, WorkspaceId) already serves lookups by UserId. This index serves lookups by
        // workspace: access lists and the authorizer.
        modelBuilder.Entity<WorkspaceAccess>()
            .HasIndex(wa => new { wa.WorkspaceId, wa.UserId });

        // For NotificationEmailJob, which looks for the few who have emails turned on every 15 minutes.
        modelBuilder.Entity<WorkspaceAccess>()
            .HasIndex(wa => wa.UserId, "IX_WorkspaceAccesses_EmailsOn")
            .HasFilter("\"EmailInterval\" <> 0");

        modelBuilder.Entity<WorkspaceAccess>()
            .Property(wa => wa.JoinedAt)
            .HasDefaultValueSql("now()");

        // A default in the database too, so an insert from the release before the column still works.
        modelBuilder.Entity<WorkspaceAccess>()
            .Property(wa => wa.FailedEmails)
            .HasDefaultValue((short)0);

        // Who owns a workspace is only in Workspace.OwnerId.
        AllowOnlyDefinedValues(
            modelBuilder.Entity<WorkspaceAccess>(), wa => wa.Permission, except: WorkspacePermission.Owner);
        AllowOnlyDefinedValues(modelBuilder.Entity<WorkspaceAccess>(), wa => wa.EmailInterval);

        modelBuilder.Entity<WorkspaceInvite>()
            .HasOne(i => i.Workspace)
            .WithMany()
            .HasForeignKey(i => i.WorkspaceId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<WorkspaceInvite>()
            .HasOne<User>()
            .WithMany()
            .HasForeignKey(i => i.OwnerId)
            .OnDelete(DeleteBehavior.Cascade);

        AllowOnlyDefinedValues(
            modelBuilder.Entity<WorkspaceInvite>(), i => i.DefaultPermission, except: WorkspacePermission.Owner);

        modelBuilder.Entity<WorkspaceInvite>()
            .HasIndex(i => i.WorkspaceId);

        modelBuilder.Entity<WorkspaceInvite>()
            .HasIndex(i => i.Expiration);

        // ---------- User preferences (one row per account) -------------

        modelBuilder.Entity<UserPreferences>()
            .Property(p => p.Locale).HasDefaultValue(WorkspaceLocale.En);

        modelBuilder.Entity<UserPreferences>()
            .Property(p => p.Theme).HasDefaultValue(AppTheme.System);

        modelBuilder.Entity<UserPreferences>()
            .Property(p => p.AnimationsEnabled).HasDefaultValue(true);

        AllowOnlyDefinedValues(modelBuilder.Entity<UserPreferences>(), p => p.Locale);
        AllowOnlyDefinedValues(modelBuilder.Entity<UserPreferences>(), p => p.Theme);

        modelBuilder.Entity<UserPreferences>()
            .HasIndex(e => e.OwnerId)
            .IsUnique();

        modelBuilder.Entity<UserPreferences>()
            .HasOne<User>()
            .WithOne()
            .HasForeignKey<UserPreferences>(p => p.OwnerId)
            .OnDelete(DeleteBehavior.Cascade);

        // ---------- User settings per workspace -------------

        modelBuilder.Entity<UserWorkspaceSettings>()
            .HasKey(s => new { s.UserId, s.WorkspaceId });

        // Hangs off the access row, like AiTokenAllocation: whoever loses access and joins again starts with the defaults.
        modelBuilder.Entity<UserWorkspaceSettings>()
            .HasOne<WorkspaceAccess>()
            .WithOne()
            .HasForeignKey<UserWorkspaceSettings>(s => new { s.UserId, s.WorkspaceId })
            .OnDelete(DeleteBehavior.Cascade);

        // ---------- Board config -------------

        // Enforces linked-list ordering: each workspace can have at most one board per PreviousBoard pointer.
        // NULLs stay distinct (unlike Items), because move_private_board parks a board at NULL mid-move, so the
        // single head is not enforced here. WorkspaceId leads, so this also serves lookups by workspace.
        // The migration replaces this index with an equivalent DEFERRABLE INITIALLY DEFERRED unique
        // constraint (see BoardChainConstraint), as for Items below.
        modelBuilder.Entity<Board>()
            .HasIndex(e => new { e.WorkspaceId, e.PreviousBoard })
            .HasDatabaseName(BoardChainConstraint.Name)
            .IsUnique();

        modelBuilder.Entity<Board>()
            .HasMany(q => q.Items)
            .WithOne(q => q.Board)
            .HasForeignKey(q => q.BoardId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Board>()
            .HasOne(pb => pb.Color)
            .WithMany(bc => bc.Boards)
            .HasForeignKey(pb => pb.ColorId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<Board>()
            .Property(e => e.CreatedAt)
            .HasDefaultValueSql("now()");

        modelBuilder.Entity<Board>()
            .Property(e => e.UpdatedAt)
            .HasDefaultValueSql("now()");

        // ---------- Item config -------------

        // A board's items form a linked list through PreviousItem, and exactly one item (the head) has
        // PreviousItem NULL. NULLS NOT DISTINCT makes the database enforce that single head.
        // The migration replaces this index with an equivalent DEFERRABLE INITIALLY DEFERRED unique
        // constraint (see ItemChainConstraint), because list edits pass through states with two heads
        // or a duplicate PreviousItem before they end valid, and EF cannot declare a deferrable one.
        modelBuilder.Entity<Item>()
            .HasIndex(i => new { i.BoardId, i.PreviousItem })
            .HasDatabaseName(ItemChainConstraint.Name)
            .AreNullsDistinct(false)
            .IsUnique();

        modelBuilder.Entity<Item>()
            .OwnsOne(i => i.Props, nav => nav.ToJson());

        // The user, not the membership: someone who leaves the workspace stays the assignee, shown as a former member
        // (FormerMembers).
        ClearWhenAccountIsDeleted(modelBuilder.Entity<Item>(), i => i.AssigneeUserId);

        AllowOnlyDefinedValues(modelBuilder.Entity<Item>(), i => i.Priority);

        // ---------- Workspace archive (1:1 per workspace) -------------

        modelBuilder.Entity<WorkspaceArchive>()
            .HasIndex(a => a.WorkspaceId)
            .IsUnique();

        modelBuilder.Entity<Workspace>()
            .HasOne(w => w.Archive)
            .WithOne(a => a.Workspace)
            .HasForeignKey<WorkspaceArchive>(a => a.WorkspaceId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<WorkspaceArchive>()
            .HasMany(a => a.Items)
            .WithOne(i => i.Archive)
            .HasForeignKey(i => i.ArchiveId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<ArchivedItem>()
            .HasOne(i => i.Category)
            .WithMany()
            .HasForeignKey(i => i.CategoryId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<ArchivedItem>()
            .OwnsOne(i => i.Props, nav => nav.ToJson());

        // Serves the archive list (newest first); ArchiveId leads, so it also serves lookups by archive.
        modelBuilder.Entity<ArchivedItem>()
            .HasIndex(i => new { i.ArchiveId, i.ArchivedAt });

        ClearWhenAccountIsDeleted(modelBuilder.Entity<ArchivedItem>(), i => i.AssigneeUserId);
        ClearWhenAccountIsDeleted(modelBuilder.Entity<ArchivedItem>(), i => i.ArchivedByUserId);

        AllowOnlyDefinedValues(modelBuilder.Entity<ArchivedItem>(), i => i.Priority);

        // ---------- Category Item config -------------

        modelBuilder.Entity<Category>()
            .HasIndex(c => c.WorkspaceId);

        modelBuilder.Entity<Category>()
            .HasMany(i => i.Items)
            .WithOne(q => q.Category)
            .HasForeignKey(q => q.CategoryId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<Category>()
            .HasOne(q => q.ColorTag)
            .WithMany(i => i.CategoryColors)
            .HasForeignKey(f => f.ColorTagId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<Category>()
            .HasOne(c => c.Workspace)
            .WithMany(w => w.Categories)
            .HasForeignKey(c => c.WorkspaceId)
            .OnDelete(DeleteBehavior.Cascade);

        // ---------- Workspace Settings config -------------

        modelBuilder.Entity<WorkspaceSettings>()
            .OwnsOne(e => e.Preferences, nav => nav.ToJson());

        modelBuilder.Entity<WorkspaceSettings>()
            .Property(e => e.CreatedAt)
            .HasDefaultValueSql("now()");

        modelBuilder.Entity<WorkspaceSettings>()
            .Property(e => e.UpdatedAt)
            .HasDefaultValueSql("now()");

        modelBuilder.Entity<WorkspaceSettings>()
            .Property(e => e.LogRetentionDays)
            .HasDefaultValue((short)0);

        modelBuilder.Entity<WorkspaceSettings>()
            .ToTable(t => t.HasCheckConstraint(
                "CK_WorkspaceSettings_LogRetentionDays",
                "\"LogRetentionDays\" IN (0, 3, 7, 14, 30)"));

        // ---------- Workspace activity log -------------

        modelBuilder.Entity<WorkspaceLog>()
            .HasOne(l => l.Workspace)
            .WithMany(w => w.Logs)
            .HasForeignKey(l => l.WorkspaceId)
            .OnDelete(DeleteBehavior.Cascade);

        // Serves the paginated read (newest first) and the purge's join.
        modelBuilder.Entity<WorkspaceLog>()
            .HasIndex(l => new { l.WorkspaceId, l.CreatedAt, l.Id })
            .IsDescending(false, true, true)
            .HasDatabaseName("IX_WorkspaceLogs_WorkspaceId_CreatedAt");

        modelBuilder.Entity<WorkspaceLog>()
            .Property(l => l.CreatedAt)
            .HasDefaultValueSql("now()");

        ClearWhenAccountIsDeleted(modelBuilder.Entity<WorkspaceLog>(), l => l.ActorUserId);
        ClearWhenAccountIsDeleted(modelBuilder.Entity<WorkspaceLog>(), l => l.SubjectUserId);

        // ---------- Notifications -------------

        modelBuilder.Entity<Notification>()
            .HasOne<User>()
            .WithMany()
            .HasForeignKey(n => n.OwnerId)
            .OnDelete(DeleteBehavior.Cascade);

        ClearWhenAccountIsDeleted(modelBuilder.Entity<Notification>(), n => n.ActorUserId);

        // Serves the bell: a user's visible notifications newest first, and the unread count.
        modelBuilder.Entity<Notification>()
            .HasIndex(n => new { n.OwnerId, n.CreatedAt, n.Id })
            .IsDescending(false, true, true)
            .HasDatabaseName("IX_Notifications_OwnerId_CreatedAt");

        // Serve the retention purge (RetentionPurge), which runs across all owners. By default hidden rows are deleted
        // a week after dismissal, so the partial index stays small.
        modelBuilder.Entity<Notification>()
            .HasIndex(n => n.CreatedAt);

        modelBuilder.Entity<Notification>()
            .HasIndex(n => n.HiddenAt)
            .HasFilter("\"HiddenAt\" IS NOT NULL");

        modelBuilder.Entity<Notification>()
            .Property(n => n.CreatedAt)
            .HasDefaultValueSql("now()");

        modelBuilder.Entity<Notification>()
            .OwnsOne(n => n.Data, nav => nav.ToJson());


        // ---------- AI usage -------------

        // The key leads with the payer and month, which is what the quota check sums over, then the workspace, which
        // the workspace's AI usage tab reads. Only the payer has a foreign key: the actor can be
        // AiUsageCounter.DeletedAccountsActorId, which has no user row, and a deleted workspace's rows stay.
        modelBuilder.Entity<AiUsageCounter>()
            .HasKey(c => new { c.PayerUserId, c.PeriodStart, c.WorkspaceId, c.ActorUserId });

        modelBuilder.Entity<AiUsageCounter>()
            .HasOne<User>()
            .WithMany()
            .HasForeignKey(c => c.PayerUserId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<AiUsageCounter>()
            .HasIndex(c => new { c.ActorUserId, c.PeriodStart });

        modelBuilder.Entity<AiUsageCounter>()
            .Property(c => c.UpdatedAt)
            .HasDefaultValueSql("now()");

        // The quota check reads one member's limit in one workspace; the workspace's AI usage tab reads them all.
        modelBuilder.Entity<AiTokenAllocation>()
            .HasKey(a => new { a.WorkspaceId, a.MemberUserId });

        // Hangs off the member's access row, so every way of losing access (leaving, removal, account or workspace
        // deletion) takes the limit with it.
        modelBuilder.Entity<AiTokenAllocation>()
            .HasOne<WorkspaceAccess>()
            .WithMany()
            .HasForeignKey(a => new { a.MemberUserId, a.WorkspaceId })
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<AiTokenAllocation>()
            .Property(a => a.UpdatedAt)
            .HasDefaultValueSql("now()");

        // ---------- Emails that wait to be sent -------------

        modelBuilder.Entity<PendingEmail>()
            .HasOne<User>()
            .WithMany()
            .HasForeignKey(e => e.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        // The content holds an address, and base64 has no @. See EmailEncryptedConstraint.
        modelBuilder.Entity<PendingEmail>()
            .ToTable(t => t.HasCheckConstraint(
                "CK_PendingEmails_Content_Encrypted",
                "\"Content\" <> '' AND strpos(\"Content\", '@') = 0"));

        // ---------- Timed jobs -------------

        modelBuilder.Entity<JobRun>()
            .HasKey(r => r.Name);
    }

    /// <summary>
    /// A reference to an account that becomes null when the account is deleted, so the row outlives it. The index is for
    /// that deletion, which looks the rows up by this column. It leaves out the rows without a user.
    /// </summary>
    private static void ClearWhenAccountIsDeleted<TEntity>(
        EntityTypeBuilder<TEntity> entity,
        Expression<Func<TEntity, Guid?>> userId)
        where TEntity : class
    {
        var column = entity.Property(userId).Metadata.Name;

        entity.HasOne<User>()
            .WithMany()
            .HasForeignKey(column)
            .OnDelete(DeleteBehavior.SetNull);
        entity.HasIndex(column)
            .HasFilter($"\"{column}\" IS NOT NULL");
    }

    /// <summary>
    /// A check constraint that refuses numbers the enum doesn't have. A new value in the enum then needs a migration, so
    /// this is not for enums meant to grow, such as <see cref="NotificationKind"/>. <paramref name="except"/> is a value
    /// that is never stored.
    /// </summary>
    private static void AllowOnlyDefinedValues<TEntity, TEnum>(
        EntityTypeBuilder<TEntity> entity,
        Expression<Func<TEntity, TEnum>> property,
        TEnum? except = null)
        where TEntity : class
        where TEnum : struct, Enum =>
        AllowOnly(entity, entity.Property(property).Metadata.Name,
            Enum.GetValues<TEnum>().Where(value => !value.Equals(except)));

    /// <summary>For a nullable column. Null passes a check constraint, so it stays allowed.</summary>
    private static void AllowOnlyDefinedValues<TEntity, TEnum>(
        EntityTypeBuilder<TEntity> entity,
        Expression<Func<TEntity, TEnum?>> property)
        where TEntity : class
        where TEnum : struct, Enum =>
        AllowOnly(entity, entity.Property(property).Metadata.Name, Enum.GetValues<TEnum>());

    private static void AllowOnly<TEntity, TEnum>(
        EntityTypeBuilder<TEntity> entity,
        string column,
        IEnumerable<TEnum> allowed)
        where TEntity : class
        where TEnum : struct, Enum
    {
        var values = string.Join(", ", allowed.Select(value => value.ToString("D")));

        entity.ToTable(t => t.HasCheckConstraint(
            $"CK_{entity.Metadata.GetTableName()}_{column}",
            $"\"{column}\" IN ({values})"));
    }
}
