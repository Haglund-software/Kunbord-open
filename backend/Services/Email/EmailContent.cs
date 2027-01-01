using backend.Models;

namespace backend.Services;

/// <summary>
/// What an email says, in one language. <see cref="EmailLayout"/> writes it as plain text and as HTML, so the two always
/// say the same.
/// </summary>
public sealed record EmailContent
{
    public required WorkspaceLocale Language { get; init; }

    /// <summary>Logged when sending fails, so it never holds anything that is encrypted in the database.</summary>
    public required string Subject { get; init; }

    public required string Intro { get; init; }

    public IReadOnlyList<string> List { get; init; } = [];

    /// <summary>Null when there is nothing the reader can do in Kunbord.</summary>
    public EmailButton? Button { get; init; }

    /// <summary>The small print, such as why they get the email.</summary>
    public required string Footer { get; init; }
}

/// <summary>What the reader can do. In plain text the link is written out below the label.</summary>
public sealed record EmailButton(string Label, string Link);
