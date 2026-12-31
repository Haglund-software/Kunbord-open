using backend.Data;
using backend.Features;
using backend.Models;
using backend.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace backend.Startup;

/// <summary>What sends the emails. <see cref="AuthSetup.EmailProviderFor"/> chooses it.</summary>
internal enum EmailProvider
{
    None,
    Smtp,
    Resend,

    /// <summary>Only writes each email's link to the log.</summary>
    Log,
}

public static class AuthSetup
{
    /// <summary>Shortest password accepted. The frontend reads it from <c>GET api/auth/config</c>.</summary>
    public const int MinPasswordLength = 12;

    /// <summary>Longest password accepted: hashing a very long one would let a request burn CPU.</summary>
    public const int MaxPasswordLength = 128;

    /// <summary>The sign-in cookie's name.</summary>
    public const string CookieName = "kunbord_session";

    /// <summary>How long a sign-in lasts without use; each use renews it.</summary>
    public static readonly TimeSpan SessionLifetime = TimeSpan.FromDays(14);

    /// <summary>
    /// How often a signed-in request rechecks the account. A deleted account, a changed password or a changed role
    /// takes effect within this time.
    /// </summary>
    public static readonly TimeSpan SecurityStampInterval = TimeSpan.FromMinutes(1);

    /// <summary>
    /// Email and password accounts with ASP.NET Core Identity, stored in <see cref="DataContext"/>, with instance roles
    /// (<see cref="backend.Authorization.InstanceRoles"/>) and an HttpOnly sign-in cookie. Every endpoint needs a
    /// signed-in user unless it is marked <c>[AllowAnonymous]</c> (or <c>.AllowAnonymous()</c>).
    /// </summary>
    public static WebApplicationBuilder AddKunbordAuth(this WebApplicationBuilder builder)
    {
        builder.Services.AddIdentity<User, IdentityRole<Guid>>(options =>
            {
                // Length matters more than character classes, which only push people towards "Password1!".
                options.Password.RequiredLength = MinPasswordLength;
                options.Password.RequireDigit = false;
                options.Password.RequireLowercase = false;
                options.Password.RequireUppercase = false;
                options.Password.RequireNonAlphanumeric = false;

                options.User.RequireUniqueEmail = true;
                // Five wrong passwords lock the account for Identity's default five minutes.
                options.Lockout.MaxFailedAccessAttempts = 5;
                options.Lockout.AllowedForNewUsers = true;
            })
            .AddEntityFrameworkStores<DataContext>()
            // Encrypts emails and tokens on their way to the database, and looks accounts up by the email's hash.
            .AddUserStore<EncryptedUserStore>()
            .AddDefaultTokenProviders();

        // Confirming the email needs a way to send it. Without SMTP or Resend, accounts work unconfirmed. Not read from
        // the sender: Development's only logs the links, and requires nothing.
        builder.Services.AddOptions<IdentityOptions>()
            .Configure<IOptions<SmtpOptions>, IOptions<ResendOptions>>((options, smtp, resend) =>
                options.SignIn.RequireConfirmedEmail = smtp.Value.IsConfigured || resend.Value.IsConfigured);

        builder.Services.AddOptions<AuthOptions>()
            .BindConfiguration(AuthOptions.SectionName)
            .ValidateDataAnnotations()
            .ValidateOnStart();
        builder.Services.AddOptions<SmtpOptions>()
            .BindConfiguration(SmtpOptions.SectionName)
            .ValidateDataAnnotations()
            .Validate<IConfiguration>(
                (smtp, configuration) => !smtp.IsConfigured
                    || Uri.TryCreate(configuration[AuthEmails.PublicUrlKey], UriKind.Absolute, out _),
                $"{AuthEmails.PublicUrlKey} must be the absolute address of the frontend when Smtp:Host is set.")
            .ValidateOnStart();
        builder.Services.AddOptions<ResendOptions>()
            .Configure<IConfiguration>((resend, configuration) =>
            {
                resend.ApiKey = configuration[ResendOptions.ApiKeySetting];
                resend.From = configuration[ResendOptions.FromSetting];
            })
            .ValidateDataAnnotations()
            .Validate<IConfiguration>(
                (resend, configuration) => !resend.IsConfigured
                    || Uri.TryCreate(configuration[AuthEmails.PublicUrlKey], UriKind.Absolute, out _),
                $"{AuthEmails.PublicUrlKey} must be the absolute address of the frontend when {ResendOptions.ApiKeySetting} is set.")
            .Validate<IOptions<SmtpOptions>>(
                (resend, smtp) => !resend.IsConfigured || !smtp.Value.IsConfigured,
                $"Set either Smtp:Host (SMTP_HOST) or {ResendOptions.ApiKeySetting}, not both.")
            .ValidateOnStart();
        builder.Services.AddHttpClient(ResendAuthEmailSender.ClientName, client =>
        {
            client.BaseAddress = new Uri("https://api.resend.com/");
            client.Timeout = TimeSpan.FromSeconds(30);
            // Resend answers 403 to a request without one, and HttpClient sends none by itself.
            client.DefaultRequestHeaders.UserAgent.ParseAdd("Kunbord");
        });

        builder.Services.AddSingleton<AuthEmails>();
        builder.Services.AddSingleton<IAuthEmailSender>(CreateEmailSender);
        builder.Services.AddSingleton<AuthEmailOutbox>();
        builder.Services.AddHostedService<AuthEmailDelivery>();
        // The emails say how long their links work; the tokens in them must expire then.
        builder.Services.Configure<DataProtectionTokenProviderOptions>(options =>
            options.TokenLifespan = TimeSpan.FromHours(AuthEmails.LinkLifetimeHours));

        builder.Services.Configure<SecurityStampValidatorOptions>(options =>
            options.ValidationInterval = SecurityStampInterval);

        var securePolicy = CookieSecure(builder.Environment, builder.Configuration);
        builder.Services.ConfigureApplicationCookie(options =>
        {
            options.Cookie.Name = CookieName;
            options.Cookie.HttpOnly = true;
            // Never sent on a request another site starts, so a link or form elsewhere cannot act as the user.
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.Cookie.SecurePolicy = securePolicy;
            options.ExpireTimeSpan = SessionLifetime;
            options.SlidingExpiration = true;

            // An API has no login page to redirect to: answer 401 and 403 instead. Set on the existing events, which
            // Identity uses to check the security stamp.
            options.Events.OnRedirectToLogin = context => RespondWith(context, StatusCodes.Status401Unauthorized);
            options.Events.OnRedirectToAccessDenied = context => RespondWith(context, StatusCodes.Status403Forbidden);
        });

        builder.Services.AddAuthorizationBuilder()
            .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());

        return builder;
    }

    /// <summary>
    /// The cookie only travels over HTTPS, except in Development and where <c>PUBLIC_URL</c> says people open Kunbord
    /// over plain HTTP, such as <c>http://192.168.1.50</c> on a home network. Browsers drop a Secure cookie there, so
    /// nobody could sign in. A request that does come in over HTTPS still gets a Secure one.
    /// </summary>
    private static CookieSecurePolicy CookieSecure(IHostEnvironment environment, IConfiguration configuration)
    {
        var plainHttp = Uri.TryCreate(configuration[AuthEmails.PublicUrlKey], UriKind.Absolute, out var publicUrl)
            && publicUrl.Scheme == Uri.UriSchemeHttp;
        return environment.IsDevelopment() || plainHttp ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    }

    /// <summary>
    /// SMTP or Resend when one is configured; without either, Development logs each email's link and elsewhere email is
    /// off. Reads the configuration instead of the options, so that <see cref="JobSetup"/> can ask while it still
    /// registers services.
    /// </summary>
    internal static EmailProvider EmailProviderFor(IConfiguration configuration, IHostEnvironment environment)
    {
        if (!string.IsNullOrWhiteSpace(configuration[$"{SmtpOptions.SectionName}:{nameof(SmtpOptions.Host)}"]))
            return EmailProvider.Smtp;
        if (!string.IsNullOrWhiteSpace(configuration[ResendOptions.ApiKeySetting]))
            return EmailProvider.Resend;
        return environment.IsDevelopment() ? EmailProvider.Log : EmailProvider.None;
    }

    private static IAuthEmailSender CreateEmailSender(IServiceProvider services)
    {
        var provider = EmailProviderFor(
            services.GetRequiredService<IConfiguration>(), services.GetRequiredService<IHostEnvironment>());
        return provider switch
        {
            EmailProvider.Smtp => ActivatorUtilities.CreateInstance<SmtpAuthEmailSender>(services),
            EmailProvider.Resend => ActivatorUtilities.CreateInstance<ResendAuthEmailSender>(services),
            EmailProvider.Log => ActivatorUtilities.CreateInstance<LogAuthEmailSender>(services),
            _ => new DisabledAuthEmailSender(),
        };
    }

    private static Task RespondWith(RedirectContext<CookieAuthenticationOptions> context, int statusCode)
    {
        context.Response.StatusCode = statusCode;
        return Task.CompletedTask;
    }
}
