using System.Diagnostics.CodeAnalysis;

namespace backend.Util;

/// <summary>
/// The address people open Kunbord on, from <c>PUBLIC_URL</c>, e.g. <c>https://kunbord.example.com</c>. Links in emails
/// point there.
/// </summary>
public static class PublicUrl
{
    public const string Setting = "PUBLIC_URL";

    /// <summary>The address of a frontend page, such as <c>reset-password</c>, or of the app itself for an empty path.</summary>
    public static string To(IConfiguration configuration, string path = "") =>
        $"{(configuration[Setting] ?? string.Empty).TrimEnd('/')}/{path}";

    /// <summary>
    /// False when it is not set, or not a whole web address. Without <c>http://</c> or <c>https://</c>,
    /// <c>localhost:3000</c> would pass for an absolute address of the kind "localhost:", and no link would work.
    /// </summary>
    public static bool TryRead(IConfiguration configuration, [NotNullWhen(true)] out Uri? address) =>
        Uri.TryCreate(configuration[Setting], UriKind.Absolute, out address)
        && address.Scheme is "http" or "https";
}
