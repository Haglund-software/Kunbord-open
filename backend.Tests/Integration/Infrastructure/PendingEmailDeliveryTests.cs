using backend.Data;
using backend.Models;
using backend.Services;
using backend.Startup;
using backend.Tests.Integration.Auth;
using backend.Tests.Integration.Fixtures;
using MailKit.Net.Smtp;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace backend.Tests.Integration.Infrastructure;

/// <summary>
/// The emails that wait in the database until they are sent. The endpoints that leave them there are in
/// <see cref="AuthEndpointsTests"/>. The backend of the fixture doesn't notice the emails here, because nothing wakes it.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class PendingEmailDeliveryTests(PostgresIntegrationFixture fixture) : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly FakeEmailSender _sender = new();

    /// <summary>A pass covers the whole database.</summary>
    public async ValueTask InitializeAsync() => await WithDatabaseAsync(db => db.PendingEmails.ExecuteDeleteAsync(Ct));

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;

    [Fact]
    public async Task AnEmail_IsStoredEncrypted_AndSentOnceTheWayItWasWritten()
    {
        var email = await AddAsync();
        var stored = await StoredAsync(email);
        Assert.DoesNotContain(email.To, stored.Content);
        Assert.DoesNotContain(email.Subject, stored.Content);

        Assert.Equal(Timeout.InfiniteTimeSpan, await SendDueAsync());
        await SendDueAsync();

        var sent = Assert.Single(_sender.SentTo(email.To));
        Assert.Equal(email, sent);
        Assert.Equal(email.Id, sent.Id);
        Assert.Empty(await AllAsync());
    }

    [Fact]
    public async Task AFailedEmail_WaitsLongerEachTime_WhileTheOthersAreSent_AndARestartTriesItAtOnce()
    {
        var failing = await AddAsync();
        var other = await AddAsync();
        var attempts = 0;
        _sender.OnSend = (email, _) =>
        {
            if (email.To != failing.To) return Task.CompletedTask;
            attempts++;
            throw new SmtpCommandException(SmtpErrorCode.RecipientNotAccepted, SmtpStatusCode.MailboxUnavailable, "Refused");
        };

        foreach (var wait in new[] { 30, 60, 120 })
        {
            var next = await SendDueAsync();
            Assert.InRange(next.TotalSeconds, wait - 10, wait);

            // Not again before its time.
            var before = attempts;
            await SendDueAsync();
            Assert.Equal(before, attempts);
            await UpdateAsync(failing, e => e.NextAttemptAt = DateTime.UtcNow);
        }

        Assert.Equal((3, 3), (attempts, (await StoredAsync(failing)).FailedAttempts));
        Assert.Single(_sender.SentTo(other.To));

        await UpdateAsync(failing, e => e.NextAttemptAt = DateTime.UtcNow.AddHours(5));
        _sender.OnSend = null;
        await SendDueAsync(everything: true);
        Assert.Single(_sender.SentTo(failing.To));
        Assert.Empty(await AllAsync());
    }

    [Fact]
    public async Task TwoBackends_DoNotSendTheSameEmail_AlsoWhenOneJustStarted()
    {
        var email = await AddAsync();
        _sender.OnSend = (_, ct) => Task.Delay(TimeSpan.FromMilliseconds(500), ct);

        await Task.WhenAll(SendDueAsync(), SendDueAsync(), SendDueAsync(everything: true));

        Assert.Single(_sender.SentTo(email.To));
        Assert.Empty(await AllAsync());
    }

    [Fact]
    public async Task ABackendThatCrashedWhileSending_KeepsTheEmailOnlyForAWhile()
    {
        var email = await AddAsync();
        await UpdateAsync(email, e => e.ClaimedUntil = DateTime.UtcNow.AddMinutes(1));

        // Looks again soon, but not in a tight loop.
        Assert.InRange((await SendDueAsync(everything: true)).TotalSeconds, 1, 60);
        Assert.Empty(_sender.SentTo(email.To));

        await UpdateAsync(email, e => e.ClaimedUntil = DateTime.UtcNow.AddSeconds(-1));
        await SendDueAsync();
        Assert.Single(_sender.SentTo(email.To));
    }

    [Fact]
    public async Task StoppingWhileAnEmailIsSent_LeavesItForTheNextStart()
    {
        var email = await AddAsync();
        using var stopping = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        _sender.OnSend = async (_, ct) =>
        {
            await stopping.CancelAsync();
            ct.ThrowIfCancellationRequested();
        };

        await Assert.ThrowsAnyAsync<OperationCanceledException>(
            () => Delivery(_sender).SendDueAsync(everything: false, stopping.Token));

        var stored = await StoredAsync(email);
        Assert.Equal((0, null), (stored.FailedAttempts, stored.ClaimedUntil));
        _sender.OnSend = null;
        await SendDueAsync();
        Assert.Single(_sender.SentTo(email.To));
    }

    [Fact]
    public async Task AfterAWeek_AnEmailIsGivenUp()
    {
        var old = await AddAsync();
        var recent = await AddAsync();
        await UpdateAsync(old, e => e.CreatedAt = DateTime.UtcNow - PendingEmailDelivery.GiveUpAfter - TimeSpan.FromMinutes(1));
        await UpdateAsync(recent, e => e.CreatedAt = DateTime.UtcNow - PendingEmailDelivery.GiveUpAfter + TimeSpan.FromMinutes(1));

        await SendDueAsync(everything: true);

        Assert.Empty(_sender.SentTo(old.To));
        Assert.Single(_sender.SentTo(recent.To));
        Assert.Empty(await AllAsync());
    }

    [Fact]
    public async Task WithEmailOff_TheEmailsAreKept()
    {
        var email = await AddAsync();
        using var delivery = Delivery(new FakeEmailSender { IsEnabled = false });

        await delivery.StartAsync(Ct);
        await delivery.ExecuteTask!.WaitAsync(TimeSpan.FromSeconds(5), Ct);

        Assert.Equal(email.UserId, Assert.Single(await AllAsync()).UserId);
    }

    [Fact]
    public async Task DeletingTheAccount_DeletesItsEmails()
    {
        var email = await AddAsync();
        await AddAsync();

        await WithDatabaseAsync(db => db.Users.Where(u => u.Id == email.UserId).ExecuteDeleteAsync(Ct));

        Assert.NotEqual(email.UserId, Assert.Single(await AllAsync()).UserId);
    }

    private PendingEmailDelivery Delivery(IEmailSender sender)
    {
        var services = fixture.Factory.Services;
        return new PendingEmailDelivery(
            services.GetRequiredService<PendingEmails>(),
            sender,
            services.GetRequiredService<IServiceScopeFactory>(),
            services.GetRequiredService<StartupReadiness>(),
            NullLogger<PendingEmailDelivery>.Instance);
    }

    private async Task<TimeSpan> SendDueAsync(bool everything = false)
    {
        using var delivery = Delivery(_sender);
        return await delivery.SendDueAsync(everything, Ct);
    }

    /// <summary>An email to a new account, saved the way the endpoints do it.</summary>
    private async Task<EmailMessage> AddAsync()
    {
        var userId = await fixture.CreateAccountAsync("user_pending_email");
        var email = new EmailMessage(
            userId, $"{userId:N}@example.com", "Endret æøå", "Text", "<p>Html & more</p>", Link: null, $"{Guid.NewGuid()}");
        await WithDatabaseAsync(async db =>
        {
            var user = await db.Users.SingleAsync(u => u.Id == userId, Ct);
            fixture.Factory.Services.GetRequiredService<PendingEmails>().Add(db, user, email);
            return await db.SaveChangesAsync(Ct);
        });
        return email;
    }

    private Task<List<PendingEmail>> AllAsync() =>
        WithDatabaseAsync(db => db.PendingEmails.AsNoTracking().ToListAsync(Ct));

    private async Task<PendingEmail> StoredAsync(EmailMessage email) =>
        Assert.Single(await AllAsync(), e => e.UserId == email.UserId);

    private Task<int> UpdateAsync(EmailMessage email, Action<PendingEmail> change) => WithDatabaseAsync(async db =>
    {
        change(await db.PendingEmails.SingleAsync(e => e.UserId == email.UserId, Ct));
        return await db.SaveChangesAsync(Ct);
    });

    private async Task<T> WithDatabaseAsync<T>(Func<DataContext, Task<T>> work)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        return await work(scope.ServiceProvider.GetRequiredService<DataContext>());
    }
}
