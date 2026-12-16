using System.Collections.Concurrent;
using backend.Features;

namespace backend.Tests.Integration.Fixtures;

/// <summary>
/// Keeps every account email instead of sending it, so tests can follow the links. Emails arrive from the background
/// delivery a moment after the request that queued them, in the order they were queued: wait with
/// <see cref="WaitForAsync"/>.
/// </summary>
public sealed class FakeAuthEmailSender : IAuthEmailSender
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(10);

    private readonly ConcurrentQueue<AuthEmail> _sent = new();

    public bool IsEnabled { get; init; } = true;

    public Task SendAsync(AuthEmail email, CancellationToken ct = default)
    {
        _sent.Enqueue(email);
        return Task.CompletedTask;
    }

    /// <summary>The emails sent to <paramref name="address"/> so far, oldest first.</summary>
    public IReadOnlyList<AuthEmail> SentTo(string address) =>
        _sent.Where(e => string.Equals(e.To, address, StringComparison.OrdinalIgnoreCase)).ToList();

    /// <summary>
    /// Waits until at least <paramref name="count"/> emails to <paramref name="address"/> link to the frontend page
    /// <paramref name="page"/> (e.g. <c>reset-password</c>), and returns those emails, oldest first.
    /// </summary>
    public async Task<IReadOnlyList<AuthEmail>> WaitForAsync(string address, string page, int count = 1)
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
