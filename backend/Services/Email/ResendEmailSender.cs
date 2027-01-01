using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;

namespace backend.Services;

/// <summary>Sends through Resend's HTTPS API (<see cref="ResendOptions"/>), one request per email.</summary>
public sealed class ResendEmailSender(IHttpClientFactory clients, IOptions<ResendOptions> options) : IEmailSender
{
    /// <summary>The named <see cref="HttpClient"/> with Resend's address and the timeout.</summary>
    public const string ClientName = "resend";

    public bool IsEnabled => true;

    public async Task SendAsync(EmailMessage email, CancellationToken ct = default)
    {
        var resend = options.Value;
        // Both are checked at startup whenever a key is set, and this sender is only used then.
        var apiKey = resend.ApiKey ?? throw new InvalidOperationException($"{ResendOptions.ApiKeySetting} is not set.");
        var from = resend.From ?? throw new InvalidOperationException($"{ResendOptions.FromSetting} is not set.");

        using var request = new HttpRequestMessage(HttpMethod.Post, "emails")
        {
            Content = JsonContent.Create(new SendEmailRequest(
                from,
                [email.To],
                email.Subject,
                email.Text,
                email.Html,
                EmailMessage.Headers,
                [new Attachment(EmailLogo.FileName, EmailLogo.Png, EmailLogo.ContentId)])),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey.Trim());
        request.Headers.Add("Idempotency-Key", email.Id);

        using var client = clients.CreateClient(ClientName);
        using var response = await client.SendAsync(request, ct);
        if (response.IsSuccessStatusCode)
            return;

        // Only the error's name, never its message: that can hold the recipient's address, which must not be logged.
        var name = await ErrorNameAsync(response, ct);
        throw new HttpRequestException(
            $"Resend answered {(int)response.StatusCode} ({name}). Its dashboard shows the details.",
            inner: null,
            response.StatusCode);
    }

    /// <summary>The <c>name</c> of Resend's error, such as <c>validation_error</c>.</summary>
    private static async Task<string> ErrorNameAsync(HttpResponseMessage response, CancellationToken ct)
    {
        const string unknown = "no error name";
        try
        {
            using var error = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
            return error.RootElement.ValueKind == JsonValueKind.Object
                && error.RootElement.TryGetProperty("name", out var property)
                && property.ValueKind == JsonValueKind.String
                && property.GetString() is string name
                // A name is a short identifier; anything else is not what was expected, and is not logged.
                && name.Length is > 0 and <= 64
                && name.All(c => char.IsAsciiLetter(c) || c == '_')
                    ? name
                    : unknown;
        }
        catch (JsonException)
        {
            return unknown;
        }
    }

    /// <summary>The body of <c>POST /emails</c>.</summary>
    private sealed record SendEmailRequest(
        string From,
        string[] To,
        string Subject,
        string Text,
        string Html,
        IReadOnlyDictionary<string, string> Headers,
        Attachment[] Attachments);

    /// <summary>With a content id, an image the HTML shows instead of a file to download.</summary>
    private sealed record Attachment(
        string Filename, byte[] Content, [property: JsonPropertyName("content_id")] string ContentId);
}
