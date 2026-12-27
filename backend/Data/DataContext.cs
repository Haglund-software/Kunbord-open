using backend.Authorization;
using backend.Models;
using backend.Services;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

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

        // The primary key (UserId, WorkspaceId) already serves lookups by UserId. This index serves lookups by
        // workspace: access lists and the authorizer.
        modelBuilder.Entity<WorkspaceAccess>()
            .HasIndex(wa => new { wa.WorkspaceId, wa.UserId });

        modelBuilder.Entity<WorkspaceAccess>()
            .HasIndex(wa => wa.WorkspaceId)
            .IsUnique()
            .HasFilter($"\"Permission\" = {(int)WorkspacePermission.Owner}");

        modelBuilder.Entity<WorkspaceAccess>()
            .Property(wa => wa.JoinedAt)
            .HasDefaultValueSql("now()");

        modelBuilder.Entity<WorkspaceInvite>()
            .HasOne(i => i.Workspace)
            .WithMany()
            .HasForeignKey(i => i.WorkspaceId)
            .OnDelete(DeleteBehavior.Cascade);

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

        modelBuilder.Entity<UserWorkspaceSettings>()
            .HasOne<User>()
            .WithMany()
            .HasForeignKey(s => s.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<UserWorkspaceSettings>()
            .HasOne<Workspace>()
            .WithMany()
            .HasForeignKey(s => s.WorkspaceId)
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

        // ---------- Notifications -------------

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

        // Hangs off the member's access row, so every way of losing access (leaving, removal, the workspace going
        // private, account or workspace deletion) takes the limit with it.
        modelBuilder.Entity<AiTokenAllocation>()
            .HasOne<WorkspaceAccess>()
            .WithMany()
            .HasForeignKey(a => new { a.MemberUserId, a.WorkspaceId })
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<AiTokenAllocation>()
            .Property(a => a.UpdatedAt)
            .HasDefaultValueSql("now()");

        // ---------- Timed jobs -------------

        modelBuilder.Entity<JobRun>()
            .HasKey(r => r.Name);
    }

}
