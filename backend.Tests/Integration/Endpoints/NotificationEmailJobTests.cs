using System.Net;
using System.Net.Http.Json;
using backend.Data;
using backend.Features;
using backend.Models;
using backend.Services;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using MailKit.Net.Smtp;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using MimeKit;
using Xunit;

namespace backend.Tests.Integration.Endpoints;

/// <summary>
/// Who <see cref="NotificationEmailJob"/> emails, about which notifications, and what happens when an email can't be sent.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class NotificationEmailJobTests(PostgresIntegrationFixture fixture) : IAsyncLifetime
{
    private static readonly TimeSpan Grace = NotificationEmailJob.GracePeriod;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly Outbox _outbox = new();

    /// <summary>A run covers the whole database, so nobody from an earlier test may still be due.</summary>
    public async ValueTask InitializeAsync() =>
        await WithDatabaseAsync(db => db.WorkspaceAccesses.ExecuteUpdateAsync(s => s
            .SetProperty(wa => wa.EmailInterval, EmailNotificationInterval.Off)
            .SetProperty(wa => wa.LastNotificationEmailAt, (DateTime?)null), Ct));

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;

    [Fact]
    public async Task UnreadNotifications_AreEmailedOnce()
    {
        using var person = await NewPersonAsync();
        var workspaceId = await NewWorkspaceAsync(person, "Marketing", "hourly", clock: Ago(hours: 5));
        await AddNotificationsAsync(person, workspaceId, Ago(hours: 4), Ago(hours: 3));

        Assert.Equal(1, await RunAsync());

        var email = Assert.Single(_outbox.Sent);
        Assert.Equal((person.Id, $"{TestUsers.NameOf(person.Id)}@test.invalid"), (email.UserId, email.To));
        Assert.Equal("2 new notifications in Kunbord", email.Subject);
        Assert.Contains("- Marketing: 2\n", email.Text);

        // Still unread and the interval has passed again, but they have been emailed.
        await SetClockBackAsync(workspaceId, TimeSpan.FromHours(1));
        Assert.Equal(0, await RunAsync());
        await AddNotificationsAsync(person, workspaceId, Ago(hours: 1));
        Assert.Equal(1, await RunAsync());
        Assert.Contains("- Marketing: 1\n", _outbox.Sent[^1].Text);
    }

    [Theory]
    [InlineData("read")]
    [InlineData("hide")]
    public async Task ANotificationThatWasReadOrDismissed_IsNotEmailed(string action)
    {
        using var person = await NewPersonAsync();
        var workspaceId = await NewWorkspaceAsync(person, "Marketing", "hourly", clock: Ago(hours: 3));
        var ids = await AddNotificationsAsync(person, workspaceId, Ago(hours: 2), Ago(hours: 1));

        (await person.Client.PutAsync($"/api/notifications/{ids[0]}/{action}", null, Ct)).EnsureSuccessStatusCode();
        Assert.Equal(1, await RunAsync());
        Assert.Contains("- Marketing: 1\n", Assert.Single(_outbox.Sent).Text);

        await SetClockAsync(workspaceId, Ago(hours: 3));
        (await person.Client.PutAsync($"/api/notifications/{ids[1]}/{action}", null, Ct)).EnsureSuccessStatusCode();
        Assert.Equal(0, await RunAsync());
    }

    [Fact]
    public async Task ANewNotification_WaitsUntilThereWasTimeToDismissIt_AndIsNotLostToAnEarlierEmail()
    {
        using var person = await NewPersonAsync();
        var workspaceId = await NewWorkspaceAsync(person, "Marketing", "hourly", clock: Ago(hours: 3));
        var newest = Assert.Single(await AddNotificationsAsync(person, workspaceId, DateTime.UtcNow - Grace / 2));

        Assert.Equal(0, await RunAsync());

        await AddNotificationsAsync(person, workspaceId, Ago(hours: 1));
        Assert.Equal(1, await RunAsync());
        Assert.Contains("- Marketing: 1\n", Assert.Single(_outbox.Sent).Text);

        // An hour later. The newest one was too new for that email, so it is in the next.
        var hour = TimeSpan.FromHours(1);
        await SetClockBackAsync(workspaceId, hour);
        await WithDatabaseAsync(db => db.Notifications
            .Where(n => n.OwnerId == person.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.CreatedAt, n => n.CreatedAt - hour), Ct));
        Assert.Equal(1, await RunAsync());
        Assert.Contains("- Marketing: 1\n", _outbox.Sent[^1].Text);

        Assert.True(await WithDatabaseAsync(db => db.Notifications.AnyAsync(n => n.Id == newest && n.ReadAt == null, Ct)));
    }

    [Fact]
    public async Task NotificationsFromBeforeEmailsWereTurnedOn_AreNotEmailed()
    {
        using var person = await NewPersonAsync();
        var workspaceId = await NewWorkspaceAsync(person, "Marketing", "hourly", clock: Ago(hours: 3));
        await AddNotificationsAsync(person, workspaceId, Ago(hours: 4));

        Assert.Equal(0, await RunAsync());
    }

    [Theory]
    [InlineData("hourly", 1)]
    [InlineData("sixHours", 6)]
    [InlineData("daily", 24)]
    [InlineData("threeDays", 72)]
    [InlineData("weekly", 168)]
    [InlineData("monthly", 720)]
    public async Task AnEmail_WaitsForTheChosenInterval(string interval, int hours)
    {
        using var person = await NewPersonAsync();
        // The last email went out when the grace period after the clock had passed.
        var lastEmail = DateTime.UtcNow - TimeSpan.FromHours(hours);
        var workspaceId = await NewWorkspaceAsync(person, "Marketing", interval, clock: lastEmail - Grace + TimeSpan.FromMinutes(10));
        await AddNotificationsAsync(person, workspaceId, DateTime.UtcNow - Grace - TimeSpan.FromMinutes(1));

        Assert.Equal(0, await RunAsync());

        // Runs are not exactly an even time apart: a minute early still counts.
        await SetClockAsync(workspaceId, lastEmail - Grace + TimeSpan.FromMinutes(1));
        Assert.Equal(1, await RunAsync());
    }

    [Fact]
    public async Task WorkspacesDueTogether_ShareOneEmail_AndTheOthersAreLeftOut()
    {
        using var person = await NewPersonAsync();
        var first = await NewWorkspaceAsync(person, "First", "hourly", clock: Ago(hours: 30));
        var second = await NewWorkspaceAsync(person, "Second", "daily", clock: Ago(hours: 30));
        var weekly = await NewWorkspaceAsync(person, "Weekly", "weekly", clock: Ago(hours: 30));
        var off = await NewWorkspaceAsync(person, "Off", "off", clock: null);
        var weeklyClock = await ClockAsync(weekly);
        foreach (var workspaceId in new[] { first, second, weekly, off })
            await AddNotificationsAsync(person, workspaceId, Ago(hours: 1));

        Assert.Equal(1, await RunAsync());

        var email = Assert.Single(_outbox.Sent);
        Assert.Equal("2 new notifications in Kunbord", email.Subject);
        Assert.Contains("\n\n- First: 1\n- Second: 1\n\n", email.Text);
        Assert.Equal(await ClockAsync(first), await ClockAsync(second));
        Assert.Equal(weeklyClock, await ClockAsync(weekly));
        Assert.Null(await ClockAsync(off));
    }

    [Fact]
    public async Task APersonWithSeveralWorkspaces_GetsAtMostOneEmailAnHour()
    {
        using var person = await NewPersonAsync();
        var emailed = await NewWorkspaceAsync(person, "Emailed", "hourly", clock: DateTime.UtcNow - Grace);
        var overdue = await NewWorkspaceAsync(person, "Overdue", "hourly", clock: Ago(hours: 3));
        await AddNotificationsAsync(person, overdue, Ago(hours: 1));

        Assert.Equal(0, await RunAsync());

        // An hour after the email about the first workspace, both are due.
        await SetClockBackAsync(emailed, TimeSpan.FromHours(1));
        await AddNotificationsAsync(person, emailed, Ago(hours: 1));
        Assert.Equal(1, await RunAsync());
        Assert.Contains("\n\n- Emailed: 1\n- Overdue: 1\n\n", Assert.Single(_outbox.Sent).Text);
    }

    [Fact]
    public async Task AnUnconfirmedAddress_GetsNoEmail()
    {
        using var person = await NewPersonAsync();
        var workspaceId = await NewWorkspaceAsync(person, "Marketing", "hourly", clock: Ago(hours: 3));
        await AddNotificationsAsync(person, workspaceId, Ago(hours: 1));
        await SetConfirmedAsync(false);
        Assert.Equal(0, await RunAsync());

        await SetConfirmedAsync(true);
        Assert.Equal(1, await RunAsync());

        Task<int> SetConfirmedAsync(bool confirmed) => WithDatabaseAsync(db => db.Users
            .Where(u => u.Id == person.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.EmailConfirmed, confirmed), Ct));
    }

    [Fact]
    public async Task TheEmail_IsInTheReadersLanguage()
    {
        using var person = await NewPersonAsync();
        (await person.Client.PatchAsJsonAsync("/api/userpreferences", new { locale = "no" }, Ct)).EnsureSuccessStatusCode();
        var workspaceId = await NewWorkspaceAsync(person, "Marketing", "hourly", clock: Ago(hours: 3));
        await AddNotificationsAsync(person, workspaceId, Ago(hours: 1));

        await RunAsync();

        Assert.Equal("1 nytt varsel i Kunbord", Assert.Single(_outbox.Sent).Subject);
    }

    [Fact]
    public async Task DismissingWhileTheRunEmailsSomeoneElse_StillStopsTheEmail()
    {
        using var first = await NewPersonAsync();
        using var second = await NewPersonAsync();
        await AddNotificationsAsync(
            first, await NewWorkspaceAsync(first, "First", "hourly", clock: Ago(hours: 4)), Ago(hours: 1));
        await AddNotificationsAsync(
            second, await NewWorkspaceAsync(second, "Second", "hourly", clock: Ago(hours: 3)), Ago(hours: 1));
        // Whoever comes second dismisses theirs while the other one's is sent: the order is random.
        _outbox.OnSend = async email =>
            (await (email.UserId == first.Id ? second : first).Client.PutAsync("/api/notifications/read-all", null, Ct))
                .EnsureSuccessStatusCode();

        Assert.Equal(1, await RunAsync());

        Assert.Single(_outbox.Sent);
    }

    [Fact]
    public async Task TwoEmailsWithTheSameText_HaveDifferentOccasions_ButARetryDoesNot()
    {
        using var person = await NewPersonAsync();
        var workspaceId = await NewWorkspaceAsync(person, "Marketing", "hourly", clock: Ago(hours: 5));
        await AddNotificationsAsync(person, workspaceId, Ago(hours: 4));

        // Resend got the email, but its answer was lost, so the next run sends it again.
        var attempts = new List<EmailMessage>();
        _outbox.OnSend = email =>
        {
            attempts.Add(email);
            return attempts.Count == 1 ? Task.FromException(new HttpRequestException("Lost")) : Task.CompletedTask;
        };
        Assert.Equal(0, await RunAsync());
        Assert.Equal(1, await RunAsync());

        await SetClockAsync(workspaceId, Ago(hours: 3));
        await AddNotificationsAsync(person, workspaceId, Ago(hours: 2));
        Assert.Equal(1, await RunAsync());

        Assert.Equal(3, attempts.Count);
        Assert.Equal(attempts[0], attempts[1]);
        Assert.Equal(attempts[1].Text, attempts[2].Text);
        Assert.NotEqual(attempts[1].Occasion, attempts[2].Occasion);
    }

    [Fact]
    public async Task WhenTheMailServerIsDown_TheRunStops_AndALaterRunSendsEverything()
    {
        var people = new List<Person>();
        for (var i = 0; i <= NotificationEmailJob.MaxFailuresInARow; i++)
        {
            var person = await NewPersonAsync();
            people.Add(person);
            var workspaceId = await NewWorkspaceAsync(person, "Marketing", "hourly", clock: Ago(hours: 3));
            await AddNotificationsAsync(person, workspaceId, Ago(hours: 1));
        }

        var attempts = 0;
        _outbox.OnSend = _ =>
        {
            attempts++;
            return Task.FromException(new IOException("No connection"));
        };
        await Assert.ThrowsAsync<InvalidOperationException>(RunAsync);
        Assert.Equal(NotificationEmailJob.MaxFailuresInARow, attempts);

        _outbox.OnSend = null;
        Assert.Equal(people.Count, await RunAsync());
        Assert.Equal(people.Select(p => p.Id).Order(), _outbox.Sent.Select(e => e.UserId).Order());
        people.ForEach(person => person.Dispose());
    }

    [Fact]
    public async Task ARunThatIsOutOfTime_EndsNormally_AndTheNextOneSendsTheRest()
    {
        using var first = await NewPersonAsync();
        using var second = await NewPersonAsync();
        foreach (var person in new[] { first, second })
            await AddNotificationsAsync(
                person, await NewWorkspaceAsync(person, "Marketing", "hourly", clock: Ago(hours: 3)), Ago(hours: 1));
        // However long the queries before it take, the time is up once the first email is out.
        var stopAfter = TimeSpan.FromSeconds(2);
        _outbox.OnSend = _ => Task.Delay(stopAfter, Ct);

        Assert.Equal(1, await RunAsync(stopAfter));

        _outbox.OnSend = null;
        Assert.Equal(1, await RunAsync());
        Assert.Equal(new[] { first.Id, second.Id }.Order(), _outbox.Sent.Select(e => e.UserId).Order());
    }

    /// <summary>
    /// Refusing everyone is about the server's settings or a quota, not about the people: "554 Relay access denied", or a
    /// limit that is reported once the message is sent.
    /// </summary>
    [Theory]
    [InlineData(SmtpErrorCode.RecipientNotAccepted, SmtpStatusCode.TransactionFailed)]
    [InlineData(SmtpErrorCode.MessageNotAccepted, SmtpStatusCode.MailboxUnavailable)]
    public async Task WhenTheMailServerRefusesEveryone_ALaterRunStillSendsEverything(SmtpErrorCode refused, SmtpStatusCode status)
    {
        var people = new List<Person>();
        for (var i = 0; i <= NotificationEmailJob.MaxFailuresInARow; i++)
        {
            var person = await NewPersonAsync();
            people.Add(person);
            var workspaceId = await NewWorkspaceAsync(person, "Marketing", "hourly", clock: Ago(hours: 3));
            await AddNotificationsAsync(person, workspaceId, Ago(hours: 1));
        }

        var attempts = 0;
        _outbox.OnSend = _ =>
        {
            attempts++;
            return Task.FromException(new SmtpCommandException(refused, status, "Refused"));
        };
        // Whether the run fails is up to the job.
        await Record.ExceptionAsync(RunAsync);

        _outbox.OnSend = null;
        await RunAsync();
        Assert.Equal(people.Select(p => p.Id).Order(), _outbox.Sent.Select(e => e.UserId).Order());
        Assert.Equal(NotificationEmailJob.MaxFailuresInARow, attempts);
        people.ForEach(person => person.Dispose());
    }

    [Fact]
    public async Task AnEmailThatKeepsFailing_IsNotTriedAtEveryRun()
    {
        const int runs = 10;
        using var person = await NewPersonAsync();
        var workspaceId = await NewWorkspaceAsync(person, "Marketing", "hourly", clock: Ago(hours: 3));
        await AddNotificationsAsync(person, workspaceId, Ago(hours: 1));
        var attempts = 0;
        _outbox.OnSend = _ =>
        {
            attempts++;
            return Task.FromException(new HttpRequestException("Bad address", null, HttpStatusCode.UnprocessableEntity));
        };

        for (var run = 0; run < runs; run++)
            await RunAsync();

        // No time passes between these runs. A few quick attempts are fine, but then the email has to wait.
        Assert.InRange(attempts, 1, runs / 2);
    }

    [Fact]
    public async Task PeopleWhoseEmailAlwaysFails_DoNotHoldUpTheRest()
    {
        var failing = new List<Person>();
        for (var i = 0; i < NotificationEmailJob.MaxFailuresInARow; i++)
        {
            var person = await NewPersonAsync();
            failing.Add(person);
            await AddNotificationsAsync(
                person, await NewWorkspaceAsync(person, "Failing", "hourly", clock: Ago(hours: 9)), Ago(hours: 1));
        }
        using var healthy = await NewPersonAsync();
        await AddNotificationsAsync(
            healthy, await NewWorkspaceAsync(healthy, "Healthy", "hourly", clock: Ago(hours: 3)), Ago(hours: 1));
        _outbox.OnSend = email => email.UserId == healthy.Id
            ? Task.CompletedTask
            : Task.FromException(new HttpRequestException("Bad address", null, HttpStatusCode.UnprocessableEntity));

        // A run stops before the healthy one only when all the others happen to come first, which is one in four.
        for (var run = 0; run < 30 && _outbox.Sent.Count == 0; run++)
            await Record.ExceptionAsync(RunAsync);

        Assert.Equal(healthy.Id, Assert.Single(_outbox.Sent).UserId);
        failing.ForEach(person => person.Dispose());
    }

    [Fact]
    public async Task AWorkspaceNameThatCannotBeDecrypted_IsLeftOut_AndTheEmailIsStillSent()
    {
        using var person = await NewPersonAsync();
        var damaged = await NewWorkspaceAsync(person, "Damaged", "hourly", clock: Ago(hours: 9));
        var healthy = await NewWorkspaceAsync(person, "Healthy", "hourly", clock: Ago(hours: 3));
        await AddNotificationsAsync(person, damaged, Ago(hours: 1));
        await AddNotificationsAsync(person, healthy, Ago(hours: 1));
        var unreadable = Convert.ToBase64String(new byte[64]);
        await WithDatabaseAsync(db => db.Workspaces
            .Where(w => w.Id == damaged)
            .ExecuteUpdateAsync(s => s.SetProperty(w => w.Name, unreadable), Ct));

        Assert.Equal(1, await RunAsync());

        Assert.Contains("\n\n- A shared workspace: 1\n- Healthy: 1\n\n", Assert.Single(_outbox.Sent).Text);
        // Neither is emailed again, and nothing counts as a failure of the person's address.
        Assert.Equal(await ClockAsync(healthy), await ClockAsync(damaged));
        Assert.Equal((0, null), await RetryAsync(damaged));
        Assert.Equal(0, await RunAsync());
    }

    [Fact]
    public async Task AnAddressThatCannotBeDecrypted_OnlyHoldsUpItsOwnEmail()
    {
        using var unlucky = await NewPersonAsync();
        await AddNotificationsAsync(
            unlucky, await NewWorkspaceAsync(unlucky, "Unlucky", "hourly", clock: Ago(hours: 9)), Ago(hours: 1));
        using var healthy = await NewPersonAsync();
        await AddNotificationsAsync(
            healthy, await NewWorkspaceAsync(healthy, "Healthy", "hourly", clock: Ago(hours: 3)), Ago(hours: 1));
        var address = await WithDatabaseAsync(db => db.Users.Where(u => u.Id == unlucky.Id).Select(u => u.Email).SingleAsync(Ct));
        await SetAddressAsync(Convert.ToBase64String(new byte[64]));

        Assert.Equal(1, await RunAsync());
        Assert.Equal(healthy.Id, Assert.Single(_outbox.Sent).UserId);

        await SetAddressAsync(address);
        Assert.Equal(1, await RunAsync());
        Assert.Contains("- Unlucky: 1\n", _outbox.Sent[^1].Text);

        Task<int> SetAddressAsync(string? encrypted) => WithDatabaseAsync(db => db.Users
            .Where(u => u.Id == unlucky.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.Email, encrypted), Ct));
    }

    /// <summary>
    /// The first failure is tried again at the next run, and then the wait grows: to a day, or to an hour when the server
    /// says that it may pass. Once an email is sent, the next failure starts from the beginning.
    /// </summary>
    [Theory]
    [InlineData(SmtpStatusCode.MailboxUnavailable, new[] { 0, 1, 2, 4, 8, 16, 24, 24 })]
    [InlineData(SmtpStatusCode.InsufficientStorage, new[] { 0, 1, 1, 1 })]
    public async Task AnEmailThatKeepsFailing_WaitsLongerEachTime_UntilOneIsSent(SmtpStatusCode status, int[] waits)
    {
        using var person = await NewPersonAsync();
        var workspaceId = await NewWorkspaceAsync(person, "Marketing", "hourly", clock: Ago(hours: 3));
        await AddNotificationsAsync(person, workspaceId, Ago(hours: 1));
        var attempts = 0;
        _outbox.OnSend = email =>
        {
            attempts++;
            return Task.FromException(new SmtpCommandException(
                SmtpErrorCode.RecipientNotAccepted, status, MailboxAddress.Parse(email.To), "Refused"));
        };

        for (var failures = 1; failures <= waits.Length; failures++)
        {
            Assert.Equal(0, await RunAsync());
            Assert.Equal(failures, attempts);

            var (counted, retryAt) = await RetryAsync(workspaceId);
            Assert.Equal(failures, counted);
            Assert.NotNull(retryAt);
            var wait = TimeSpan.FromHours(waits[failures - 1]);
            Assert.InRange(retryAt.Value - DateTime.UtcNow, wait - TimeSpan.FromMinutes(1), wait);

            // As if that much time had passed, but not quite: the email still waits.
            if (wait == TimeSpan.Zero) continue;
            await SetRetryBackAsync(workspaceId, wait - TimeSpan.FromMinutes(10));
            Assert.Equal(0, await RunAsync());
            Assert.Equal(failures, attempts);
            await SetRetryBackAsync(workspaceId, TimeSpan.FromMinutes(10));
        }

        _outbox.OnSend = null;
        Assert.Equal(1, await RunAsync());
        Assert.Equal((0, null), await RetryAsync(workspaceId));
    }

    /// <summary>A server may take emails to its own domain and answer "relay denied" to all others.</summary>
    [Fact]
    public async Task ARefusedEmail_IsNotLost_WhenOthersGetThrough()
    {
        using var refused = await NewPersonAsync();
        await AddNotificationsAsync(
            refused, await NewWorkspaceAsync(refused, "Refused", "hourly", clock: Ago(hours: 3)), Ago(hours: 1));
        using var accepted = await NewPersonAsync();
        await AddNotificationsAsync(
            accepted, await NewWorkspaceAsync(accepted, "Accepted", "hourly", clock: Ago(hours: 3)), Ago(hours: 1));
        _outbox.OnSend = email => email.UserId == accepted.Id
            ? Task.CompletedTask
            : Task.FromException(new SmtpCommandException(
                SmtpErrorCode.RecipientNotAccepted, SmtpStatusCode.TransactionFailed, "Relay access denied"));
        Assert.Equal(1, await RunAsync());

        _outbox.OnSend = null;
        Assert.Equal(1, await RunAsync());

        Assert.Equal([accepted.Id, refused.Id], _outbox.Sent.Select(e => e.UserId));
    }

    [Fact]
    public async Task WhileAnEmailWaits_ThePersonsOtherWorkspacesWaitToo_UnlessEmailsAreTurnedOff()
    {
        using var person = await NewPersonAsync();
        var failing = await NewWorkspaceAsync(person, "Failing", "hourly", clock: Ago(hours: 3));
        await AddNotificationsAsync(person, failing, Ago(hours: 1));
        _outbox.OnSend = _ => Task.FromException(new InvalidOperationException("No password"));
        await RunAsync();
        await RunAsync();
        _outbox.OnSend = null;

        var other = await NewWorkspaceAsync(person, "Other", "hourly", clock: Ago(hours: 3));
        await AddNotificationsAsync(person, other, Ago(hours: 1));
        Assert.Equal(0, await RunAsync());

        await SetIntervalAsync(person, failing, "off");
        Assert.Equal((0, null), await RetryAsync(failing));
        Assert.Equal(1, await RunAsync());
        Assert.Contains("\n\n- Other: 1\n\n", Assert.Single(_outbox.Sent).Text);
    }

    /// <summary>
    /// A wrong setting is corrected with a restart, so nobody should wait for up to a day after it. An address that is bad
    /// gets a single attempt out of that.
    /// </summary>
    [Fact]
    public async Task TheFirstRunAfterARestart_TriesEveryoneAgain_ButABadAddressGoesBackToItsLongWait()
    {
        using var working = await NewPersonAsync();
        var workingWorkspace = await NewWorkspaceAsync(working, "Working", "hourly", clock: Ago(hours: 30));
        using var bad = await NewPersonAsync();
        var badWorkspace = await NewWorkspaceAsync(bad, "Bad", "hourly", clock: Ago(hours: 30));
        await AddNotificationsAsync(working, workingWorkspace, Ago(hours: 1));
        await AddNotificationsAsync(bad, badWorkspace, Ago(hours: 1));
        await WithDatabaseAsync(db => db.WorkspaceAccesses
            .Where(wa => wa.WorkspaceId == workingWorkspace || wa.WorkspaceId == badWorkspace)
            .ExecuteUpdateAsync(s => s
                .SetProperty(wa => wa.FailedEmails, (short)7)
                .SetProperty(wa => wa.RetryEmailAt, DateTime.UtcNow.AddHours(23)), Ct));
        var attempts = 0;
        _outbox.OnSend = email =>
        {
            attempts++;
            return email.UserId == working.Id
                ? Task.CompletedTask
                : Task.FromException(new SmtpCommandException(
                    SmtpErrorCode.RecipientNotAccepted, SmtpStatusCode.MailboxUnavailable, "No such user"));
        };
        Assert.Equal((0, 0), (await RunAsync(), attempts));

        var restart = new NotificationEmailRestart();
        Assert.Equal((1, 2), (await RunAsync(TimeSpan.FromMinutes(1), restart), attempts));

        Assert.Equal(working.Id, Assert.Single(_outbox.Sent).UserId);
        Assert.Equal((0, null), await RetryAsync(workingWorkspace));
        var (failures, retryAt) = await RetryAsync(badWorkspace);
        Assert.Equal(8, failures);
        Assert.InRange((retryAt!.Value - DateTime.UtcNow).TotalHours, 23.9, 24);

        // The runs after it wait as usual.
        Assert.Equal((0, 2), (await RunAsync(TimeSpan.FromMinutes(1), restart), attempts));
    }

    [Fact]
    public async Task TurningEmailsOffWhileOneIsSent_KeepsThemOff()
    {
        using var person = await NewPersonAsync();
        var workspaceId = await NewWorkspaceAsync(person, "Marketing", "hourly", clock: Ago(hours: 3));
        await AddNotificationsAsync(person, workspaceId, Ago(hours: 1));
        _outbox.OnSend = _ => SetIntervalAsync(person, workspaceId, "off");

        Assert.Equal(1, await RunAsync());

        Assert.Null(await ClockAsync(workspaceId));
    }

    private static DateTime Ago(int hours) => DateTime.UtcNow.AddHours(-hours);

    private Task<int> RunAsync() => RunAsync(stopAfter: TimeSpan.FromMinutes(1));

    /// <param name="restart">A new one makes it the first run after a restart. By default it is a later one.</param>
    private async Task<int> RunAsync(TimeSpan stopAfter, NotificationEmailRestart? restart = null)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var job = new NotificationEmailJob(
            services.GetRequiredService<DataContext>(),
            services.GetRequiredService<ICryptoService>(),
            services.GetRequiredService<NotificationEmails>(),
            _outbox,
            restart ?? new NotificationEmailRestart { IsHandled = true },
            services.GetRequiredService<ILogger<NotificationEmailJob>>())
        {
            StopAfter = stopAfter,
        };
        return await job.SendDueAsync(Ct);
    }

    private async Task<Person> NewPersonAsync()
    {
        var id = await fixture.CreateAccountAsync("user_ntf_email");
        return new Person(id, fixture.CreateClientForUser(id));
    }

    /// <summary>A shared workspace the person owns, with their interval set the way the app does it.</summary>
    /// <param name="clock">Null leaves it as turning emails on or off set it.</param>
    private async Task<Guid> NewWorkspaceAsync(Person person, string name, string interval, DateTime? clock)
    {
        var created = await person.Client.PostAsJsonAsync(
            "/api/workspace", new CreateWorkspaceRequest { Name = name, Publicity = WorkspacePublicity.Shared }, Ct);
        created.EnsureSuccessStatusCode();
        var workspaceId = (await created.Content.ReadFromJsonAsync<WorkspaceDto>(Ct))!.Id;

        await SetIntervalAsync(person, workspaceId, interval);
        if (clock is DateTime at)
            await SetClockAsync(workspaceId, at);
        return workspaceId;
    }

    private static async Task SetIntervalAsync(Person person, Guid workspaceId, string interval) =>
        (await person.Client.PatchAsJsonAsync(
            $"/api/workspaceaccess/me/email-notifications?workspaceId={workspaceId}", new { interval }, Ct))
        .EnsureSuccessStatusCode();

    private Task<List<Guid>> AddNotificationsAsync(Person person, Guid workspaceId, params DateTime[] createdAt) =>
        WithDatabaseAsync(async db =>
        {
            var added = createdAt.Select(at => new Notification
            {
                OwnerId = person.Id,
                Kind = NotificationKind.ItemAssigned,
                Data = new NotificationData { WorkspaceId = workspaceId },
                CreatedAt = at,
            }).ToList();
            db.Notifications.AddRange(added);
            await db.SaveChangesAsync(Ct);
            return added.Select(n => n.Id).ToList();
        });

    /// <summary>The workspaces here have one member, their owner.</summary>
    private Task<DateTime?> ClockAsync(Guid workspaceId) => WithDatabaseAsync(db => db.WorkspaceAccesses
        .Where(wa => wa.WorkspaceId == workspaceId)
        .Select(wa => wa.LastNotificationEmailAt)
        .SingleAsync(Ct));

    private Task<int> SetClockAsync(Guid workspaceId, DateTime at) => WithDatabaseAsync(db => db.WorkspaceAccesses
        .Where(wa => wa.WorkspaceId == workspaceId)
        .ExecuteUpdateAsync(s => s.SetProperty(wa => wa.LastNotificationEmailAt, at), Ct));

    private Task<(int Failures, DateTime? RetryAt)> RetryAsync(Guid workspaceId) => WithDatabaseAsync(async db =>
    {
        var access = await db.WorkspaceAccesses.AsNoTracking().SingleAsync(wa => wa.WorkspaceId == workspaceId, Ct);
        return ((int)access.FailedEmails, access.RetryEmailAt);
    });

    /// <summary>As if this much time had passed since the last attempt.</summary>
    private Task<int> SetRetryBackAsync(Guid workspaceId, TimeSpan time) => WithDatabaseAsync(db => db.WorkspaceAccesses
        .Where(wa => wa.WorkspaceId == workspaceId)
        .ExecuteUpdateAsync(s => s.SetProperty(wa => wa.RetryEmailAt, wa => wa.RetryEmailAt - time), Ct));

    /// <summary>As if this much time had passed since the last email.</summary>
    private Task<int> SetClockBackAsync(Guid workspaceId, TimeSpan time) => WithDatabaseAsync(db => db.WorkspaceAccesses
        .Where(wa => wa.WorkspaceId == workspaceId)
        .ExecuteUpdateAsync(
            s => s.SetProperty(wa => wa.LastNotificationEmailAt, wa => wa.LastNotificationEmailAt - time), Ct));

    private async Task<T> WithDatabaseAsync<T>(Func<DataContext, Task<T>> work)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        return await work(scope.ServiceProvider.GetRequiredService<DataContext>());
    }

    private sealed record Person(Guid Id, HttpClient Client) : IDisposable
    {
        public void Dispose() => Client.Dispose();
    }

    /// <summary>Keeps what is sent. <see cref="OnSend"/> runs first, and an exception from it means the email isn't.</summary>
    private sealed class Outbox : IEmailSender
    {
        public List<EmailMessage> Sent { get; } = [];

        public Func<EmailMessage, Task>? OnSend { get; set; }

        public bool IsEnabled => true;

        public async Task SendAsync(EmailMessage email, CancellationToken ct = default)
        {
            if (OnSend is not null)
                await OnSend(email);
            Sent.Add(email);
        }
    }
}
