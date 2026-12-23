using System.Net;
using System.Net.Sockets;
using backend.Features;
using MailKit.Net.Smtp;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace backend.Tests.Util;

/// <summary>The email queue and its background delivery: order, retries, and what is given up on.</summary>
public class AuthEmailDeliveryTests
{
    private static readonly AuthEmail Email = new(Guid.NewGuid(), "person@example.com", "Subject", "Body", "https://x/y?z");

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

    public static TheoryData<Exception, bool> Failures => new()
    {
        { new SmtpCommandException(SmtpErrorCode.MessageNotAccepted, SmtpStatusCode.MailboxBusy, "Try later"), true },
        { new SmtpCommandException(SmtpErrorCode.RecipientNotAccepted, SmtpStatusCode.MailboxUnavailable, "No"), false },
        { new IOException(), true },
        { new SocketException(), true },
        { new TimeoutException(), true },
        { new InvalidOperationException("No encryption offered"), false },
        { new FormatException(), false },
        { new HttpRequestException("No connection"), true },
        { new HttpRequestException("Conflict", null, HttpStatusCode.Conflict), true },
        { new HttpRequestException("Slow down", null, HttpStatusCode.TooManyRequests), true },
        { new HttpRequestException("Server error", null, HttpStatusCode.InternalServerError), true },
        { new HttpRequestException("Unavailable", null, HttpStatusCode.ServiceUnavailable), true },
        { new HttpRequestException("Bad key", null, HttpStatusCode.Unauthorized), false },
        { new HttpRequestException("Unverified domain", null, HttpStatusCode.Forbidden), false },
        { new HttpRequestException("Bad request", null, HttpStatusCode.UnprocessableEntity), false },
    };

    [Theory]
    [MemberData(nameof(Failures))]
    public void OnlyFailuresThatMayPass_AreTransient(Exception exception, bool transient) =>
        Assert.Equal(transient, AuthEmailDelivery.IsTransient(exception));

    [Fact]
    public async Task QueuedEmails_AreSentInOrder()
    {
        var ct = TestContext.Current.CancellationToken;
        var sender = new ScriptedSender();
        var outbox = new AuthEmailOutbox(sender, NullLogger<AuthEmailOutbox>.Instance);
        using var delivery = new AuthEmailDelivery(outbox, sender, NullLogger<AuthEmailDelivery>.Instance);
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
        var outbox = new AuthEmailOutbox(new ScriptedSender(), NullLogger<AuthEmailOutbox>.Instance, capacity: 1);

        outbox.Enqueue(Email);
        outbox.Enqueue(Email with { Subject = "Dropped" });

        Assert.True(outbox.Reader.TryRead(out var queued));
        Assert.Equal(Email, queued);
        Assert.False(outbox.Reader.TryRead(out _));
    }

    [Fact]
    public void WithEmailOff_NothingIsQueued()
    {
        var outbox = new AuthEmailOutbox(new DisabledAuthEmailSender(), NullLogger<AuthEmailOutbox>.Instance);

        outbox.Enqueue(Email);

        Assert.False(outbox.IsEnabled);
        Assert.False(outbox.Reader.TryRead(out _));
    }

    private static AuthEmailDelivery Delivery(IAuthEmailSender sender) =>
        new(new AuthEmailOutbox(sender, NullLogger<AuthEmailOutbox>.Instance), sender, NullLogger<AuthEmailDelivery>.Instance)
        {
            RetryDelays = [TimeSpan.Zero, TimeSpan.Zero],
        };

    /// <summary>Throws the given failures in turn, then sends.</summary>
    private sealed class ScriptedSender(params Exception[] failures) : IAuthEmailSender
    {
        private readonly Queue<Exception> _failures = new(failures);

        public int Attempts { get; private set; }

        public List<AuthEmail> Sent { get; } = [];

        public bool IsEnabled => true;

        public Task SendAsync(AuthEmail email, CancellationToken ct = default)
        {
            Attempts++;
            if (_failures.TryDequeue(out var failure))
                throw failure;
            Sent.Add(email);
            return Task.CompletedTask;
        }
    }
}
