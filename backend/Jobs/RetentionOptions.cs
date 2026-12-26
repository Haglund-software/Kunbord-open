using System.ComponentModel.DataAnnotations;

namespace backend.Jobs;

/// <summary>
/// How long <see cref="RetentionPurge"/> keeps data. Every setting has the same name in <c>.env</c>, on a host such as
/// Railway and in user secrets, so none can be set under a name that is silently ignored. The activity log is not here:
/// each workspace sets its own (<see cref="backend.Models.WorkspaceSettings.LogRetentionDays"/>).
/// <para>
/// The backend doesn't start with a value out of range. A negative one would delete data that is still in use, such as
/// invite links that haven't expired.
/// </para>
/// </summary>
public sealed class RetentionOptions
{
    public const string NotificationDaysSetting = "RETENTION_NOTIFICATION_DAYS";
    public const string DismissedNotificationDaysSetting = "RETENTION_DISMISSED_NOTIFICATION_DAYS";
    public const string InviteDaysSetting = "RETENTION_INVITE_DAYS";
    public const string AiUsageMonthsSetting = "RETENTION_AI_USAGE_MONTHS";

    private const int MaxDays = 3650;
    private const int MaxMonths = 120;

    /// <summary>Days any notification is kept after <c>CreatedAt</c>, read or not. The bell shows only the newest 50.</summary>
    [Display(Name = NotificationDaysSetting)]
    [Range(1, MaxDays)]
    public int NotificationDays { get; set; } = 90;

    /// <summary>Days a dismissed notification is kept after <c>HiddenAt</c>. Nothing reads hidden rows.</summary>
    [Display(Name = DismissedNotificationDaysSetting)]
    [Range(0, MaxDays)]
    public int DismissedNotificationDays { get; set; } = 7;

    /// <summary>
    /// Days an invite is kept after <c>Expiration</c>, so the invites tab still shows recent used and expired links. A
    /// link can only be redeemed before it expires, so this also covers redeemed links.
    /// </summary>
    [Display(Name = InviteDaysSetting)]
    [Range(0, MaxDays)]
    public int InviteDays { get; set; } = 7;

    /// <summary>
    /// Months of AI usage totals kept before the current one, for questions right after the reset. The current month
    /// always stays: the quota check sums it.
    /// </summary>
    [Display(Name = AiUsageMonthsSetting)]
    [Range(0, MaxMonths)]
    public int AiUsageMonths { get; set; } = 1;

    /// <summary>Takes the settings that are set. A blank one counts as unset, like the other optional settings.</summary>
    public void Read(IConfiguration configuration)
    {
        NotificationDays = ReadNumber(configuration, NotificationDaysSetting) ?? NotificationDays;
        DismissedNotificationDays = ReadNumber(configuration, DismissedNotificationDaysSetting) ?? DismissedNotificationDays;
        InviteDays = ReadNumber(configuration, InviteDaysSetting) ?? InviteDays;
        AiUsageMonths = ReadNumber(configuration, AiUsageMonthsSetting) ?? AiUsageMonths;
    }

    /// <summary>Null when blank. Throws, naming the setting, when it isn't a whole number.</summary>
    private static int? ReadNumber(IConfiguration configuration, string setting) =>
        string.IsNullOrWhiteSpace(configuration[setting]) ? null : configuration.GetValue<int>(setting);
}
