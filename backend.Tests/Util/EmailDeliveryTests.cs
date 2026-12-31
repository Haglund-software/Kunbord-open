using System.Net;
using System.Net.Sockets;
using backend.Services;
using MailKit.Net.Smtp;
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

        await Delivery(sender).DeliverAsync(Email, TestContext.Current.CancellationToken);

        Assert.Equal(3, sender.Attempts);
        Assert.Equal([Email], sender.Sent);
    }

    [Fact]
    public async Task TransientFailures_AreGivenUp_AfterTheLastRetry()
    {
        var sender = new ScriptedSender(new IOException(), new IOException(), new IOException(), new IOException());

        await Delivery(sender).DeliverAsync(Email, TestContext.Current.CancellationToken);

        Assert.Equal(3, sender.Attempts);
        Assert.Empty(sender.Sent);
    }

    [Fact]
    public async Task PermanentFailures_AreNotTriedAgain()
    {
        var sender = new ScriptedSender(
            new SmtpCommandException(SmtpErrorCode.RecipientNotAccepted, SmtpStatusCode.MailboxUnavailable, "No such user"));

        await Delivery(sender).DeliverAsync(Email, TestContext.Current.CancellationToken);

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

    private static EmailDelivery Delivery(IEmailSender sender) =>
        new(new EmailOutbox(sender, NullLogger<EmailOutbox>.Instance), sender, NullLogger<EmailDelivery>.Instance)
        {
            RetryDelays = [TimeSpan.Zero, TimeSpan.Zero],
        };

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
