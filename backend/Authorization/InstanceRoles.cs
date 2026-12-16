using Microsoft.AspNetCore.Identity;

namespace backend.Authorization;

/// <summary>
/// Roles for the whole Kunbord instance, not for one workspace (that is <see cref="backend.Models.WorkspacePermission"/>).
/// The first account becomes the <see cref="Owner"/>; everyone after it is a <see cref="Member"/>. The database allows
/// at most one Owner (see the <c>IX_AspNetUserRoles_SingleOwner</c> index on the user-role table).
/// </summary>
public static class InstanceRoles
{
    public const string Owner = "Owner";
    public const string Member = "Member";

    /// <summary>Fixed so the seed and the single-owner index stay the same in every database.</summary>
    public static readonly Guid OwnerId = new("e64438a6-b1c8-44c8-a9ab-26b66e7e1cdf");

    public static readonly Guid MemberId = new("6edd3e6f-109c-4c49-a392-aa2caefa7684");

    /// <summary>The seeded roles. Every value is fixed, so a migration only changes when this list does.</summary>
    public static IdentityRole<Guid>[] All =>
    [
        new()
        {
            Id = OwnerId,
            Name = Owner,
            NormalizedName = "OWNER",
            ConcurrencyStamp = "c89c8aab-a0f7-44dc-be5d-a2a1d1431146",
        },
        new()
        {
            Id = MemberId,
            Name = Member,
            NormalizedName = "MEMBER",
            ConcurrencyStamp = "36f0ce92-f601-469c-a25b-aeacb9fb3412",
        },
    ];
}
