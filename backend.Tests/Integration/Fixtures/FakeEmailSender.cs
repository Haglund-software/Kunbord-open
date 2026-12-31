using System.Collections.Concurrent;
using backend.Services;

namespace backend.Tests.Integration.Fixtures;

/// <summary>
/// Keeps every queued email instead of sending it, so tests can follow the links. Emails arrive from the background
/// delivery a moment after the request that queued them, in the order they were queued: wait with
/// <see cref="WaitForAsync"/>.
/// </summary>
public sealed class FakeEmailSender : IEmailSender
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(10);

    private readonly ConcurrentQueue<EmailMessage> _sent = new();

    public bool IsEnabled { get; init; } = true;

    /// <summary>Runs before each email is sent. An exception from it means the email isn't.</summary>
    public Func<EmailMessage, CancellationToken, Task>? OnSend { get; set; }

    public async Task SendAsync(EmailMessage email, CancellationToken ct = default)
    {
        if (OnSend is not null)
            await OnSend(email, ct);
        _sent.Enqueue(email);
    }

    /// <summary>The emails sent to <paramref name="address"/> so far, oldest first.</summary>
    public IReadOnlyList<EmailMessage> SentTo(string address) =>
        _sent.Where(e => string.Equals(e.To, address, StringComparison.OrdinalIgnoreCase)).ToList();

    /// <summary>
    /// Waits until at least <paramref name="count"/> emails to <paramref name="address"/> link to the frontend page
    /// <paramref name="page"/> (e.g. <c>reset-password</c>), and returns those emails, oldest first.
    /// </summary>
    public Task<IReadOnlyList<EmailMessage>> WaitForAsync(string address, string page, int count = 1) =>
        WaitForAsync(address, $"\"{page}\"", e => e.Link?.Contains($"/{page}?") == true, count);

    /// <summary>The same for emails with this <paramref name="subject"/>, for those without a link.</summary>
    public Task<IReadOnlyList<EmailMessage>> WaitForSubjectAsync(string address, string subject, int count = 1) =>
        WaitForAsync(address, $"\"{subject}\"", e => e.Subject == subject, count);

    /// <summary>The same for any other emails. <paramref name="wanted"/> describes them when they don't arrive.</summary>
    public async Task<IReadOnlyList<EmailMessage>> WaitForAsync(
        string address, string wanted, Func<EmailMessage, bool> matches, int count = 1)
    {
        var deadline = DateTime.UtcNow + Patience;
        while (true)
        {
            var matching = SentTo(address).Where(matches).ToList();
            if (matching.Count >= count)
                return matching;
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException($"Expected {count} {wanted} emails to {address}; {matching.Count} arrived.");
            await Task.Delay(TimeSpan.FromMilliseconds(20));
        }
    }
}
