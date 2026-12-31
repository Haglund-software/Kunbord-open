using System.Net;
using System.Text.Json;
using backend.Services;
using Microsoft.Extensions.Options;
using Xunit;

namespace backend.Tests.Util;

/// <summary>The request sent to Resend, and what a refusal tells the log. Nothing leaves the machine.</summary>
public class ResendEmailSenderTests
{
    private static readonly EmailMessage Email = new(Guid.NewGuid(), "person@example.com", "Subject", "Text", "<p>Html</p>", "https://x/y?z");

    [Fact]
    public async Task SendsOneEmail_WithTheKeyAndTheSender()
    {
        var resend = new FakeResend(HttpStatusCode.OK, """{"id":"1"}""");

        await Sender(resend).SendAsync(Email, TestContext.Current.CancellationToken);

        var request = Assert.Single(resend.Requests);
        Assert.Equal("POST https://api.resend.com/emails", request.Line);
        Assert.Equal("Bearer re_key", request.Authorization);
        using var body = JsonDocument.Parse(request.Body);
        Assert.Equal("Kunbord <kunbord@example.com>", body.RootElement.GetProperty("from").GetString());
        Assert.Equal(Email.To, Assert.Single(body.RootElement.GetProperty("to").EnumerateArray()).GetString());
        Assert.Equal(Email.Subject, body.RootElement.GetProperty("subject").GetString());
        Assert.Equal(Email.Text, body.RootElement.GetProperty("text").GetString());
        Assert.Equal(Email.Html, body.RootElement.GetProperty("html").GetString());
        Assert.Equal("auto-generated", body.RootElement.GetProperty("headers").GetProperty("Auto-Submitted").GetString());
        var logo = Assert.Single(body.RootElement.GetProperty("attachments").EnumerateArray());
        Assert.Equal(EmailLogo.ContentId, logo.GetProperty("content_id").GetString());
        Assert.Equal(EmailLogo.FileName, logo.GetProperty("filename").GetString());
        Assert.Equal(EmailLogo.Png, logo.GetProperty("content").GetBytesFromBase64());
    }

    [Fact]
    public async Task ARetry_HasTheSameIdempotencyKey_AndAnotherEmailDoesNot()
    {
        var ct = TestContext.Current.CancellationToken;
        var resend = new FakeResend(HttpStatusCode.OK, "{}");
        var sender = Sender(resend);

        await sender.SendAsync(Email, ct);
        await sender.SendAsync(Email, ct);
        await sender.SendAsync(Email with { Text = "Another link" }, ct);
        await sender.SendAsync(Email with { Occasion = "The same text a day later" }, ct);

        var keys = resend.Requests.Select(request => request.IdempotencyKey).ToList();
        Assert.Equal(keys[0], keys[1]);
        Assert.Equal(3, keys.Distinct().Count());
    }

    [Theory]
    [InlineData("""{"name":"validation_error","message":"You can only send to owner@example.com"}""", "validation_error")]
    [InlineData("""{"name":"person@example.com"}""", "no error name")]
    [InlineData("<html>person@example.com</html>", "no error name")]
    public async Task ARefusal_CarriesTheStatusAndTheErrorName_ButNoAddress(string response, string name)
    {
        var resend = new FakeResend(HttpStatusCode.Forbidden, response);

        var exception = await Assert.ThrowsAsync<HttpRequestException>(
            () => Sender(resend).SendAsync(Email, TestContext.Current.CancellationToken));

        Assert.Equal(HttpStatusCode.Forbidden, exception.StatusCode);
        Assert.Contains($"403 ({name})", exception.Message);
        Assert.DoesNotContain("@", exception.ToString());
    }

    private static ResendEmailSender Sender(FakeResend resend) => new(
        resend,
        Options.Create(new ResendOptions { ApiKey = "re_key\n", From = "Kunbord <kunbord@example.com>" }));

    /// <summary>Stands in for both the client factory and Resend, answering every request the same way.</summary>
    private sealed class FakeResend(HttpStatusCode status, string response) : HttpMessageHandler, IHttpClientFactory
    {
        public List<(string Line, string? Authorization, string IdempotencyKey, string Body)> Requests { get; } = [];

        public HttpClient CreateClient(string name) =>
            new(this, disposeHandler: false) { BaseAddress = new Uri("https://api.resend.com/") };

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add((
                $"{request.Method} {request.RequestUri}",
                request.Headers.Authorization?.ToString(),
                Assert.Single(request.Headers.GetValues("Idempotency-Key")),
                await request.Content!.ReadAsStringAsync(ct)));
            return new HttpResponseMessage(status) { Content = new StringContent(response) };
        }
    }
}
