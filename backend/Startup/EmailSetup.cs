using backend.Services;
using backend.Util;
using Microsoft.Extensions.Options;

namespace backend.Startup;

/// <summary>What sends the emails. <see cref="EmailSetup.ProviderFor"/> chooses it.</summary>
internal enum EmailProvider
{
    None,
    Smtp,
    Resend,

    /// <summary>Only writes each email's link to the log.</summary>
    Log,
}

public static class EmailSetup
{
    /// <summary>
    /// How emails are sent: the settings, the sender, the queue that endpoints use, and the emails that wait in the
    /// database. What the emails say is up to each feature.
    /// </summary>
    public static WebApplicationBuilder AddKunbordEmail(this WebApplicationBuilder builder)
    {
        builder.Services.AddOptions<SmtpOptions>()
            .BindConfiguration(SmtpOptions.SectionName)
            .ValidateDataAnnotations()
            .Validate<IConfiguration>(
                (smtp, configuration) => !smtp.IsConfigured || PublicUrl.TryRead(configuration, out _),
                $"{PublicUrl.Setting} must be the address of the frontend, with http:// or https://, when Smtp:Host is set.")
            .ValidateOnStart();
        builder.Services.AddOptions<ResendOptions>()
            .Configure<IConfiguration>((resend, configuration) =>
            {
                resend.ApiKey = configuration[ResendOptions.ApiKeySetting];
                resend.From = configuration[ResendOptions.FromSetting];
            })
            .ValidateDataAnnotations()
            .Validate<IConfiguration>(
                (resend, configuration) => !resend.IsConfigured || PublicUrl.TryRead(configuration, out _),
                $"{PublicUrl.Setting} must be the address of the frontend, with http:// or https://, when "
                + $"{ResendOptions.ApiKeySetting} is set.")
            .Validate<IOptions<SmtpOptions>>(
                (resend, smtp) => !resend.IsConfigured || !smtp.Value.IsConfigured,
                $"Set either Smtp:Host (SMTP_HOST) or {ResendOptions.ApiKeySetting}, not both.")
            .ValidateOnStart();
        builder.Services.AddHttpClient(ResendEmailSender.ClientName, client =>
        {
            client.BaseAddress = new Uri("https://api.resend.com/");
            client.Timeout = TimeSpan.FromSeconds(30);
            // Resend answers 403 to a request without one, and HttpClient sends none by itself.
            client.DefaultRequestHeaders.UserAgent.ParseAdd("Kunbord");
        });

        builder.Services.AddSingleton<IEmailSender>(CreateSender);
        builder.Services.AddSingleton<EmailOutbox>();
        builder.Services.AddHostedService<EmailDelivery>();
        builder.Services.AddSingleton<PendingEmails>();
        builder.Services.AddHostedService<PendingEmailDelivery>();

        return builder;
    }

    /// <summary>
    /// SMTP or Resend when one is configured; without either, Development logs each email's link and elsewhere email is
    /// off. Reads the configuration instead of the options, so that <see cref="JobSetup"/> can ask while it still
    /// registers services.
    /// </summary>
    internal static EmailProvider ProviderFor(IConfiguration configuration, IHostEnvironment environment)
    {
        if (!string.IsNullOrWhiteSpace(configuration[$"{SmtpOptions.SectionName}:{nameof(SmtpOptions.Host)}"]))
            return EmailProvider.Smtp;
        if (!string.IsNullOrWhiteSpace(configuration[ResendOptions.ApiKeySetting]))
            return EmailProvider.Resend;
        return environment.IsDevelopment() ? EmailProvider.Log : EmailProvider.None;
    }

    private static IEmailSender CreateSender(IServiceProvider services)
    {
        var provider = ProviderFor(
            services.GetRequiredService<IConfiguration>(), services.GetRequiredService<IHostEnvironment>());
        return provider switch
        {
            EmailProvider.Smtp => ActivatorUtilities.CreateInstance<SmtpEmailSender>(services),
            EmailProvider.Resend => ActivatorUtilities.CreateInstance<ResendEmailSender>(services),
            EmailProvider.Log => ActivatorUtilities.CreateInstance<LogEmailSender>(services),
            _ => new DisabledEmailSender(),
        };
    }
}
