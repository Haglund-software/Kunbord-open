using System.Net;
using backend.Models;

namespace backend.Services;

/// <summary>
/// Turns an <see cref="EmailContent"/> into an email. The HTML is written for mail clients, not browsers: tables and
/// inline styles, because Outlook on Windows and Gmail ignore most of the rest. The style block is only for dark mode,
/// where a client supports it.
/// </summary>
public static class EmailLayout
{
    /// <param name="occasion">See <see cref="EmailMessage.Occasion"/>.</param>
    public static EmailMessage Write(Guid userId, string to, EmailContent content, string? occasion = null) =>
        new(userId, to, content.Subject, Text(content), Html(content), content.Button?.Link, occasion);

    /// <summary>The language as the frontend writes it, for the <c>lang</c> attribute and in links.</summary>
    public static string LanguageCode(WorkspaceLocale language) => language == WorkspaceLocale.No ? "no" : "en";

    private static string Text(EmailContent content)
    {
        var list = string.Join('\n', content.List.Select(line => $"- {line}"));
        var button = content.Button is null ? string.Empty : $"{content.Button.Label}:\n{content.Button.Link}";
        string[] parts = [content.Intro, list, button, content.Footer];
        return string.Join("\n\n", parts.Where(part => part.Length > 0));
    }

    /// <summary>Everything from the content is encoded: other people choose some of it, such as workspace names.</summary>
    private static string Html(EmailContent content)
    {
        var list = content.List.Count == 0
            ? string.Empty
            : $"""

              <ul class="text" style="margin:0 0 24px;padding:0 0 0 20px;font-size:16px;line-height:1.6;color:#1a1a1a">
              {string.Join('\n', content.List.Select(line => $"<li>{Encode(line)}</li>"))}
              </ul>
              """;

        var button = content.Button is null
            ? string.Empty
            : $"""

              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr><td class="button" style="background:#000000;border-radius:6px">
              <a href="{Encode(content.Button.Link)}" style="display:inline-block;padding:12px 20px;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none">{Encode(content.Button.Label)}</a>
              </td></tr>
              </table>
              """;

        return $$"""
            <!DOCTYPE html>
            <html lang="{{LanguageCode(content.Language)}}">
            <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="color-scheme" content="light dark">
            <meta name="supported-color-schemes" content="light dark">
            <title>{{Encode(content.Subject)}}</title>
            <style>
            @media (prefers-color-scheme: dark) {
              .page { background: #111111 !important; }
              .card { background: #1f1f1f !important; border-color: #3a3a3a !important; }
              .text { color: #e8e8e8 !important; }
              .note { color: #a0a0a0 !important; }
              .button { background: #ffffff !important; }
              .button a { color: #000000 !important; }
            }
            </style>
            </head>
            <body class="page" style="margin:0;padding:0;background:#f6f6f6">
            <table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f6f6f6">
            <tr><td align="center" style="padding:24px 12px">
            <table role="presentation" class="card" width="520" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:520px;background:#ffffff;border:1px solid #e2e2e2;border-radius:8px">
            <tr><td align="left" style="padding:24px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
            <img src="cid:{{EmailLogo.ContentId}}" width="176" height="48" alt="Kunbord" style="display:block;border:0;border-radius:6px">
            <p class="text" style="margin:24px 0 16px;font-size:16px;line-height:1.5;color:#1a1a1a">{{Encode(content.Intro)}}</p>{{list}}{{button}}
            <p class="note" style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#666666">{{Encode(content.Footer)}}</p>
            </td></tr>
            </table>
            </td></tr>
            </table>
            </body>
            </html>
            """;
    }

    private static string Encode(string text) => WebUtility.HtmlEncode(text);
}
