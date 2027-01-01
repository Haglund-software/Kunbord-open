namespace backend.Services;

/// <summary>
/// The logo in every email. It travels inside the email: an image on <c>PUBLIC_URL</c> wouldn't load for a Kunbord on a
/// home network, and would tell the server who opened the email. The black background is part of the image, so the white
/// logo stays readable in light and dark inboxes.
/// </summary>
public static class EmailLogo
{
    /// <summary>What the HTML calls the image: <c>src="cid:kunbord-logo"</c>.</summary>
    public const string ContentId = "kunbord-logo";

    public const string FileName = "kunbord-logo.png";

    public static byte[] Png { get; } = Read();

    private static byte[] Read()
    {
        using var resource = typeof(EmailLogo).Assembly.GetManifestResourceStream(FileName)
            ?? throw new InvalidOperationException($"{FileName} is not built into the backend.");
        using var png = new MemoryStream();
        resource.CopyTo(png);
        return png.ToArray();
    }
}
