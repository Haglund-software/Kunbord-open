using backend.Data;
using backend.Features;
using backend.Models;
using backend.Services;
using backend.Startup;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using Xunit;

namespace backend.Tests.Startup;

/// <summary>The settings <see cref="AuthSetup"/> gives Identity and its sign-in cookie.</summary>
public class AuthSetupTests
{
    [Fact]
    public void Passwords_NeedTwelveCharacters_AndNoParticularKinds()
    {
        using var app = Build();
        var password = app.Services.GetRequiredService<IOptions<IdentityOptions>>().Value.Password;

        Assert.Equal(12, password.RequiredLength);
        Assert.False(password.RequireDigit);
        Assert.False(password.RequireLowercase);
        Assert.False(password.RequireUppercase);
        Assert.False(password.RequireNonAlphanumeric);
    }

    [Fact]
    public void Accounts_HaveUniqueEmails_AndLockAfterFiveFailures()
    {
        using var app = Build();
        var options = app.Services.GetRequiredService<IOptions<IdentityOptions>>().Value;

        Assert.True(options.User.RequireUniqueEmail);
        Assert.Equal(5, options.Lockout.MaxFailedAccessAttempts);
        Assert.True(options.Lockout.AllowedForNewUsers);
    }

    [Theory]
    [InlineData(null, false)]
    [InlineData("smtp.example.com", true)]
    public void EmailConfirmation_IsRequired_OnlyWhenSmtpIsConfigured(string? smtpHost, bool required)
    {
        using var app = Build(settings: Smtp(smtpHost));

        Assert.Equal(required, app.Services.GetRequiredService<IOptions<IdentityOptions>>().Value.SignIn.RequireConfirmedEmail);
    }

    [Theory]
    [InlineData("Development", null, typeof(LogAuthEmailSender))]
    [InlineData("Production", null, typeof(DisabledAuthEmailSender))]
    [InlineData("Development", "smtp.example.com", typeof(SmtpAuthEmailSender))]
    [InlineData("Production", "smtp.example.com", typeof(SmtpAuthEmailSender))]
    public void Emails_GoThroughSmtp_OnlyWhenItIsConfigured(string environment, string? smtpHost, Type sender)
    {
        using var app = Build(environment, Smtp(smtpHost));

        Assert.IsType(sender, app.Services.GetRequiredService<IAuthEmailSender>());
    }

    [Theory]
    [InlineData(null, "https://kunbord.example.com")]
    [InlineData("kunbord", "https://kunbord.example.com")]
    [InlineData("not an address", "https://kunbord.example.com")]
    [InlineData("kunbord@example.com", null)]
    [InlineData("kunbord@example.com", "not an address")]
    public void Smtp_NeedsASender_AndThePublicAddress(string? from, string? publicUrl)
    {
        using var app = Build(settings: new()
        {
            ["Smtp:Host"] = "smtp.example.com",
            ["Smtp:From"] = from,
            [AuthEmails.PublicUrlKey] = publicUrl,
        });

        Assert.Throws<OptionsValidationException>(() => app.Services.GetRequiredService<IOptions<SmtpOptions>>().Value);
    }

    [Theory]
    [InlineData("Development", "re_key", typeof(ResendAuthEmailSender), true)]
    [InlineData("Production", "re_key", typeof(ResendAuthEmailSender), true)]
    [InlineData("Development", " ", typeof(LogAuthEmailSender), false)]
    [InlineData("Production", "", typeof(DisabledAuthEmailSender), false)]
    public void Resend_SendsAndRequiresConfirmation_OnlyWithAKey(string environment, string apiKey, Type sender, bool required)
    {
        using var app = Build(environment, Resend(apiKey));

        Assert.IsType(sender, app.Services.GetRequiredService<IAuthEmailSender>());
        Assert.Equal(required, app.Services.GetRequiredService<IOptions<IdentityOptions>>().Value.SignIn.RequireConfirmedEmail);
    }

    [Theory]
    [InlineData(null, "https://kunbord.example.com", null)]
    [InlineData("not an address", "https://kunbord.example.com", null)]
    [InlineData("kunbord@example.com", null, null)]
    [InlineData("kunbord@example.com", "not an address", null)]
    [InlineData("kunbord@example.com", "https://kunbord.example.com", "smtp.example.com")]
    public void Resend_NeedsASender_ThePublicAddress_AndNoSmtpServer(string? from, string? publicUrl, string? smtpHost)
    {
        using var app = Build(settings: new()
        {
            [ResendOptions.ApiKeySetting] = "re_key",
            [ResendOptions.FromSetting] = from,
            [AuthEmails.PublicUrlKey] = publicUrl,
            ["Smtp:Host"] = smtpHost,
            ["Smtp:From"] = "Kunbord <kunbord@example.com>",
        });

        Assert.Throws<OptionsValidationException>(() => app.Services.GetRequiredService<IOptions<ResendOptions>>().Value);
    }

    [Fact]
    public void ResendClient_NamesItself_WhichResendRequires()
    {
        using var app = Build(settings: Resend("re_key"));

        using var client = app.Services.GetRequiredService<IHttpClientFactory>().CreateClient(ResendAuthEmailSender.ClientName);

        Assert.Equal(new Uri("https://api.resend.com/"), client.BaseAddress);
        Assert.NotEmpty(client.DefaultRequestHeaders.UserAgent);
    }

    [Fact]
    public void SignUp_IsInviteOnly_UnlessConfigured()
    {
        using var byDefault = Build();
        using var open = Build(settings: new() { ["Auth:Registration"] = "Open" });

        Assert.Equal(RegistrationMode.InviteOnly, byDefault.Services.GetRequiredService<IOptions<AuthOptions>>().Value.Registration);
        Assert.Equal(RegistrationMode.Open, open.Services.GetRequiredService<IOptions<AuthOptions>>().Value.Registration);
    }

    [Fact]
    public void TheAccount_IsRecheckedEveryMinute()
    {
        using var app = Build();

        Assert.Equal(
            TimeSpan.FromMinutes(1),
            app.Services.GetRequiredService<IOptions<SecurityStampValidatorOptions>>().Value.ValidationInterval);
        // Setting the 401 and 403 responses must not have replaced the check itself.
        Assert.Equal(
            (Func<CookieValidatePrincipalContext, Task>)SecurityStampValidator.ValidatePrincipalAsync,
            Cookie(app).Events.OnValidatePrincipal);
    }

    [Theory]
    [InlineData("Development", null, CookieSecurePolicy.SameAsRequest)]
    [InlineData("Production", null, CookieSecurePolicy.Always)]
    [InlineData("Production", "not an address", CookieSecurePolicy.Always)]
    [InlineData("Production", "https://kunbord.example.com", CookieSecurePolicy.Always)]
    [InlineData("Production", "http://192.168.1.50", CookieSecurePolicy.SameAsRequest)]
    public void SignInCookie_IsHttpOnly_Strict_AndSecureUnlessServedOverHttp(
        string environment, string? publicUrl, CookieSecurePolicy secure)
    {
        using var app = Build(environment, new() { [AuthEmails.PublicUrlKey] = publicUrl });
        var cookie = Cookie(app);

        Assert.Equal(AuthSetup.CookieName, cookie.Cookie.Name);
        Assert.True(cookie.Cookie.HttpOnly);
        Assert.Equal(SameSiteMode.Strict, cookie.Cookie.SameSite);
        Assert.Equal(secure, cookie.Cookie.SecurePolicy);
        Assert.Equal(TimeSpan.FromDays(14), cookie.ExpireTimeSpan);
        Assert.True(cookie.SlidingExpiration);
    }

    [Fact]
    public async Task SignInCookie_AnswersWith401And403_InsteadOfRedirecting()
    {
        using var app = Build();
        var cookie = Cookie(app);

        var login = RedirectContext(cookie);
        await cookie.Events.RedirectToLogin(login);
        Assert.Equal(StatusCodes.Status401Unauthorized, login.Response.StatusCode);
        Assert.False(login.Response.Headers.ContainsKey("Location"));

        var denied = RedirectContext(cookie);
        await cookie.Events.RedirectToAccessDenied(denied);
        Assert.Equal(StatusCodes.Status403Forbidden, denied.Response.StatusCode);
        Assert.False(denied.Response.Headers.ContainsKey("Location"));
    }

    [Fact]
    public void Endpoints_NeedASignedInUser_UnlessMarkedAnonymous()
    {
        using var app = Build();
        var fallback = app.Services.GetRequiredService<IOptions<AuthorizationOptions>>().Value.FallbackPolicy;

        Assert.NotNull(fallback);
        Assert.Contains(fallback.Requirements, r => r is DenyAnonymousAuthorizationRequirement);
    }

    [Fact]
    public void NewUsers_GetARandomV4Id()
    {
        Assert.Equal(4, new User().Id.Version);
        Assert.NotEqual(new User().Id, new User().Id);
    }

    private static WebApplication Build(string environment = "Development", Dictionary<string, string?>? settings = null)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration.AddInMemoryCollection(settings ?? new());
        // The user store needs these registered; nothing here opens a connection or encrypts.
        builder.Services.AddDbContext<DataContext>(options => options.UseNpgsql("Host=localhost"));
        builder.Services.AddSingleton<ICryptoService, CryptoService>();
        builder.AddKunbordAuth();
        return builder.Build();
    }

    /// <summary>A complete SMTP setup with <paramref name="host"/>, or none.</summary>
    private static Dictionary<string, string?> Smtp(string? host) => host is null
        ? new()
        : new()
        {
            ["Smtp:Host"] = host,
            ["Smtp:From"] = "Kunbord <kunbord@example.com>",
            [AuthEmails.PublicUrlKey] = "https://kunbord.example.com",
        };

    /// <summary>A complete Resend setup with <paramref name="apiKey"/>; a blank key leaves it off.</summary>
    private static Dictionary<string, string?> Resend(string apiKey) => new()
    {
        [ResendOptions.ApiKeySetting] = apiKey,
        [ResendOptions.FromSetting] = "Kunbord <kunbord@example.com>",
        [AuthEmails.PublicUrlKey] = "https://kunbord.example.com",
    };

    private static CookieAuthenticationOptions Cookie(WebApplication app) =>
        app.Services.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>()
            .Get(IdentityConstants.ApplicationScheme);

    private static RedirectContext<CookieAuthenticationOptions> RedirectContext(CookieAuthenticationOptions options) =>
        new(
            new DefaultHttpContext(),
            new AuthenticationScheme(IdentityConstants.ApplicationScheme, null, typeof(CookieAuthenticationHandler)),
            options,
            new AuthenticationProperties(),
            "/Account/Login");
}
