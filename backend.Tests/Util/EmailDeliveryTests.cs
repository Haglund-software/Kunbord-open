using System.Net;
using System.Net.Sockets;
using backend.Services;
using backend.Tests.Integration.Fixtures;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace backend.Tests.Util;

/// <summary>The email queue and its background delivery: order, retries, and what is given up on.</summary>
public class EmailDeliveryTests
{
    private static readonly EmailMessage Email = new(Guid.NewGuid(), "person@example.com", "Subject", "Text", "<p>Html</p>", "https://x/y?z");

    [Fact]
    public async Task TransientFailures_AreTriedAgain_UntilTheEmailIsSent()
    {
        var sender = new ScriptedSender(new IOException("Connection reset"), new SocketException());

        await DeliverAsync(sender);

        Assert.Equal(3, sender.Attempts);
        Assert.Equal([Email], sender.Sent);
    }

    [Fact]
    public async Task TransientFailures_AreGivenUp_AfterTheLastRetry()
    {
        var sender = new ScriptedSender([.. Enumerable.Range(0, 10).Select(_ => new IOException())]);

        await DeliverAsync(sender);

        Assert.Equal(5, sender.Attempts);
        Assert.Empty(sender.Sent);
    }

    /// <summary>
    /// In an outage every email fails, and whoever asked for it doesn't hear that it was dropped. The time between the
    /// attempts is counted here instead of waited for.
    /// </summary>
    [Theory]
    [InlineData(1)]
    [InlineData(5)]
    [InlineData(12)]
    public async Task AnOutageOfSomeMinutes_LosesNoEmail(int minutes)
    {
        var elapsed = TimeSpan.Zero;
        var sender = new FakeEmailSender
        {
            OnSend = (_, _) => elapsed < TimeSpan.FromMinutes(minutes) ? throw new IOException("No connection") : Task.CompletedTask,
        };

        await DeliverAsync(sender, delay => elapsed += delay);

        Assert.Equal([Email], sender.SentTo(Email.To));
    }

    [Fact]
    public async Task PermanentFailures_AreNotTriedAgain()
    {
        var sender = new ScriptedSender(
            new SmtpCommandException(SmtpErrorCode.RecipientNotAccepted, SmtpStatusCode.MailboxUnavailable, "No such user"));

        await DeliverAsync(sender);

        Assert.Equal(1, sender.Attempts);
    }

    public static TheoryData<Exception, EmailFailure> Failures => new()
    {
        { new SmtpCommandException(SmtpErrorCode.MessageNotAccepted, SmtpStatusCode.MailboxBusy, "Try later"), EmailFailure.Temporary },
        { new SmtpCommandException(SmtpErrorCode.RecipientNotAccepted, SmtpStatusCode.MailboxUnavailable, "No"), EmailFailure.Permanent },
        { new SmtpCommandException(SmtpErrorCode.MessageNotAccepted, SmtpStatusCode.TransactionFailed, "Spam"), EmailFailure.Permanent },
        { new SmtpCommandException(SmtpErrorCode.SenderNotAccepted, SmtpStatusCode.MailboxUnavailable, "No"), EmailFailure.Permanent },
        { new IOException(), EmailFailure.Temporary },
        { new SocketException(), EmailFailure.Temporary },
        { new TimeoutException(), EmailFailure.Temporary },
        { new SslHandshakeException("Connection broke", new IOException()), EmailFailure.Temporary },
        { new SslHandshakeException("Out of time", new TaskCanceledException()), EmailFailure.Temporary },
        { new SslHandshakeException("Untrusted certificate", new System.Security.Authentication.AuthenticationException()), EmailFailure.Permanent },
        { new InvalidOperationException("No encryption offered"), EmailFailure.Permanent },
        { new FormatException(), EmailFailure.Permanent },
        { new HttpRequestException("No connection"), EmailFailure.Temporary },
        { new HttpRequestException("Conflict", null, HttpStatusCode.Conflict), EmailFailure.Temporary },
        { new HttpRequestException("Slow down", null, HttpStatusCode.TooManyRequests), EmailFailure.Temporary },
        { new HttpRequestException("Server error", null, HttpStatusCode.InternalServerError), EmailFailure.Temporary },
        { new HttpRequestException("Unavailable", null, HttpStatusCode.ServiceUnavailable), EmailFailure.Temporary },
        { new HttpRequestException("Bad key", null, HttpStatusCode.Unauthorized), EmailFailure.Permanent },
        { new HttpRequestException("Unverified domain", null, HttpStatusCode.Forbidden), EmailFailure.Permanent },
        { new HttpRequestException("Bad request", null, HttpStatusCode.UnprocessableEntity), EmailFailure.Permanent },
    };

    [Theory]
    [MemberData(nameof(Failures))]
    public void AFailure_IsTemporary_OrPermanent(Exception exception, EmailFailure failure) =>
        Assert.Equal(failure, EmailFailures.Of(exception));

    [Theory]
    [InlineData(EmailFailure.Permanent, 1, 30)]
    [InlineData(EmailFailure.Permanent, 2, 60)]
    [InlineData(EmailFailure.Permanent, 5, 480)]
    [InlineData(EmailFailure.Permanent, short.MaxValue, 24 * 60 * 60)]
    [InlineData(EmailFailure.Temporary, 5, 480)]
    [InlineData(EmailFailure.Temporary, 8, 60 * 60)]
    [InlineData(EmailFailure.Temporary, short.MaxValue, 60 * 60)]
    public void TheWait_DoublesWithEveryFailure_UpToALimit(EmailFailure failure, int failures, int seconds) =>
        Assert.Equal(
            TimeSpan.FromSeconds(seconds), EmailFailures.WaitAfter(failure, failures, first: TimeSpan.FromSeconds(30)));

    [Fact]
    public async Task QueuedEmails_AreSentInOrder()
    {
        var ct = TestContext.Current.CancellationToken;
        var sender = new ScriptedSender();
        var outbox = new EmailOutbox(sender, NullLogger<EmailOutbox>.Instance);
        using var delivery = new EmailDelivery(outbox, sender, NullLogger<EmailDelivery>.Instance);
        var emails = Enumerable.Range(0, 5).Select(i => Email with { Subject = $"Email {i}" }).ToList();

        await delivery.StartAsync(ct);
        emails.ForEach(outbox.Enqueue);
        while (sender.Sent.Count < emails.Count)
            await Task.Delay(10, ct);
        await delivery.StopAsync(ct);

        Assert.Equal(emails, sender.Sent);
    }

    [Fact]
    public async Task AnEmailThatHasToWait_DoesNotHoldUpTheOthers()
    {
        var ct = TestContext.Current.CancellationToken;
        var sender = new ScriptedSender(
            new SmtpCommandException(SmtpErrorCode.RecipientNotAccepted, SmtpStatusCode.MailboxBusy, "Try later"));
        var outbox = new EmailOutbox(sender, NullLogger<EmailOutbox>.Instance);
        using var delivery = new EmailDelivery(outbox, sender, NullLogger<EmailDelivery>.Instance)
        {
            RetryDelays = [TimeSpan.FromMinutes(1)],
        };

        await delivery.StartAsync(ct);
        outbox.Enqueue(Email);
        outbox.Enqueue(Email with { To = "someone.else@example.com" });
        for (var i = 0; i < 300 && sender.Sent.Count == 0; i++)
            await Task.Delay(10, ct);
        await delivery.StopAsync(ct);

        // One of the two was told to try later; the other one is out.
        Assert.Single(sender.Sent);
    }

    [Fact]
    public async Task AnEmailThatHadToWait_IsSentAfterwards_AlsoWithNothingNewInTheQueue()
    {
        var ct = TestContext.Current.CancellationToken;
        var sender = new ScriptedSender(new IOException(), new IOException());
        var outbox = new EmailOutbox(sender, NullLogger<EmailOutbox>.Instance);
        using var delivery = new EmailDelivery(outbox, sender, NullLogger<EmailDelivery>.Instance)
        {
            RetryDelays = [TimeSpan.FromMilliseconds(400), TimeSpan.FromMilliseconds(100)],
        };
        var emails = Enumerable.Range(0, 3).Select(i => Email with { Subject = $"Email {i}" }).ToList();

        emails.ForEach(outbox.Enqueue);
        await delivery.StartAsync(ct);
        for (var i = 0; i < 300 && sender.Sent.Count < emails.Count; i++)
            await Task.Delay(10, ct);
        await delivery.StopAsync(ct);

        // The first two failed, so the third went first; those two follow in the order they failed.
        Assert.Equal([emails[2], emails[0], emails[1]], sender.Sent);
        Assert.Equal(5, sender.Attempts);
    }

    [Fact]
    public async Task OnlySoManyEmails_WaitOutsideTheQueue()
    {
        var ct = TestContext.Current.CancellationToken;
        const int queued = EmailDelivery.MaxWaiting + 20;
        var sender = new ScriptedSender([.. Enumerable.Range(0, queued).Select(_ => new IOException())]);
        var outbox = new EmailOutbox(sender, NullLogger<EmailOutbox>.Instance, capacity: queued);
        using var delivery = new EmailDelivery(outbox, sender, NullLogger<EmailDelivery>.Instance)
        {
            RetryDelays = [TimeSpan.FromMinutes(1)],
        };

        for (var i = 0; i < queued; i++)
            outbox.Enqueue(Email);
        await delivery.StartAsync(ct);
        for (var i = 0; i < 300 && sender.Attempts < EmailDelivery.MaxWaiting; i++)
            await Task.Delay(10, ct);
        await Task.Delay(100, ct);
        await delivery.StopAsync(ct);

        Assert.Equal(EmailDelivery.MaxWaiting, sender.Attempts);
        Assert.Equal(20, outbox.Reader.Count);
    }

    [Fact]
    public void AFullQueue_DropsNewEmails()
    {
        var outbox = new EmailOutbox(new ScriptedSender(), NullLogger<EmailOutbox>.Instance, capacity: 1);

        outbox.Enqueue(Email);
        outbox.Enqueue(Email with { Subject = "Dropped" });

        Assert.True(outbox.Reader.TryRead(out var queued));
        Assert.Equal(Email, queued);
        Assert.False(outbox.Reader.TryRead(out _));
    }

    [Fact]
    public void WithEmailOff_NothingIsQueued()
    {
        var outbox = new EmailOutbox(new DisabledEmailSender(), NullLogger<EmailOutbox>.Instance);

        outbox.Enqueue(Email);

        Assert.False(outbox.IsEnabled);
        Assert.False(outbox.Reader.TryRead(out _));
    }

    /// <summary>Makes every attempt at one email. Only tells <paramref name="onWait"/> about the waits.</summary>
    private static async Task DeliverAsync(IEmailSender sender, Action<TimeSpan>? onWait = null)
    {
        using var delivery = new EmailDelivery(
            new EmailOutbox(sender, NullLogger<EmailOutbox>.Instance), sender, NullLogger<EmailDelivery>.Instance);

        var attempts = 0;
        while (await delivery.TryAsync(Email, attempts, TestContext.Current.CancellationToken) is TimeSpan delay)
        {
            onWait?.Invoke(delay);
            attempts++;
        }
    }

    /// <summary>Throws the given failures in turn, then sends.</summary>
    private sealed class ScriptedSender(params Exception[] failures) : IEmailSender
    {
        private readonly Queue<Exception> _failures = new(failures);

        public int Attempts { get; private set; }

        public List<EmailMessage> Sent { get; } = [];

        public bool IsEnabled => true;

        public Task SendAsync(EmailMessage email, CancellationToken ct = default)
        {
            Attempts++;
            if (_failures.TryDequeue(out var failure))
                throw failure;
            Sent.Add(email);
            return Task.CompletedTask;
        }
    }
}
