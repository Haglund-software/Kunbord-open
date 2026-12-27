using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace backend.Tests.Integration.Auth;

/// <summary>
/// Signs a request in as the test user named in <see cref="HeaderName"/>, with the id <see cref="TestUsers.Id"/>
/// gives that name. The first request creates the account, so a test needs no registration step. Without the header the
/// request is anonymous.
/// </summary>
public sealed class TestAuthHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "Test";
    public const string HeaderName = "X-Test-User";

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var name = Request.Headers[HeaderName].ToString();
        if (string.IsNullOrWhiteSpace(name))
            return AuthenticateResult.NoResult();

        var userId = TestUsers.Id(name);
        await TestUsers.EnsureAccountAsync(Context.RequestServices, userId, Context.RequestAborted);

        var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, userId.ToString())], SchemeName);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName));
    }
}
