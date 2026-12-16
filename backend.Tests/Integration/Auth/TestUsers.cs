using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;

namespace backend.Tests.Integration.Auth;

/// <summary>
/// Test users are named ("user_owner_..."). <see cref="Id"/> turns the name into the Kunbord id the test sign-in
/// (<see cref="TestAuthHandler"/>) gives that user, so a test can seed and query rows by it without asking the app
/// first.
/// </summary>
public static class TestUsers
{
    private static readonly ConcurrentDictionary<Guid, string> Names = new();

    public static Guid Id(string name)
    {
        var id = new Guid(MD5.HashData(Encoding.UTF8.GetBytes(name)));
        Names.TryAdd(id, name);
        return id;
    }

    /// <summary>The name behind an id from <see cref="Id"/>.</summary>
    public static string NameOf(Guid id) =>
        Names.TryGetValue(id, out var name)
            ? name
            : throw new InvalidOperationException($"{id} was not created with {nameof(TestUsers)}.{nameof(Id)}.");
}
