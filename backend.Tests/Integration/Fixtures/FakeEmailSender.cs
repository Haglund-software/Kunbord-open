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

    public Task SendAsync(EmailMessage email, CancellationToken ct = default)
    {
        _sent.Enqueue(email);
        return Task.CompletedTask;
    }

    /// <summary>The emails sent to <paramref name="address"/> so far, oldest first.</summary>
    public IReadOnlyList<EmailMessage> SentTo(string address) =>
        _sent.Where(e => string.Equals(e.To, address, StringComparison.OrdinalIgnoreCase)).ToList();

    /// <summary>
    /// Waits until at least <paramref name="count"/> emails to <paramref name="address"/> link to the frontend page
    /// <paramref name="page"/> (e.g. <c>reset-password</c>), and returns those emails, oldest first.
    /// </summary>
    public async Task<IReadOnlyList<EmailMessage>> WaitForAsync(string address, string page, int count = 1)
    {
        var deadline = DateTime.UtcNow + Patience;
        while (true)
        {
            var matching = SentTo(address).Where(e => e.Link.Contains($"/{page}?")).ToList();
            if (matching.Count >= count)
                return matching;
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException($"Expected {count} \"{page}\" emails to {address}; {matching.Count} arrived.");
            await Task.Delay(TimeSpan.FromMilliseconds(20));
        }
    }
}
