using backend.Data;
using backend.Services;
using backend.Startup;
using backend.Util;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Xunit;

namespace backend.Tests.Startup;

/// <summary>Which sender <see cref="EmailSetup"/> picks, what its settings need, and when accounts must confirm their email.</summary>
public class EmailSetupTests
{
    [Theory]
    [InlineData(null, false)]
    [InlineData("smtp.example.com", true)]
    public void EmailConfirmation_IsRequired_OnlyWhenSmtpIsConfigured(string? smtpHost, bool required)
    {
        using var app = Build(settings: Smtp(smtpHost));

        Assert.Equal(required, app.Services.GetRequiredService<IOptions<IdentityOptions>>().Value.SignIn.RequireConfirmedEmail);
    }

    [Theory]
    [InlineData("Development", null, typeof(LogEmailSender))]
    [InlineData("Production", null, typeof(DisabledEmailSender))]
    [InlineData("Development", "smtp.example.com", typeof(SmtpEmailSender))]
    [InlineData("Production", "smtp.example.com", typeof(SmtpEmailSender))]
    public void Emails_GoThroughSmtp_OnlyWhenItIsConfigured(string environment, string? smtpHost, Type sender)
    {
        using var app = Build(environment, Smtp(smtpHost));

        Assert.IsType(sender, app.Services.GetRequiredService<IEmailSender>());
    }

    [Theory]
    [InlineData(null, "https://kunbord.example.com")]
    [InlineData("kunbord", "https://kunbord.example.com")]
    [InlineData("not an address", "https://kunbord.example.com")]
    [InlineData("kunbord@example.com", null)]
    [InlineData("kunbord@example.com", "not an address")]
    [InlineData("kunbord@example.com", "kunbord.example.com")]
    [InlineData("kunbord@example.com", "kunbord.example.com:8080")]
    [InlineData("kunbord@example.com", "localhost:3000")]
    [InlineData("kunbord@example.com", "ftp://kunbord.example.com")]
    public void Smtp_NeedsASender_AndThePublicAddress(string? from, string? publicUrl)
    {
        using var app = Build(settings: new()
        {
            ["Smtp:Host"] = "smtp.example.com",
            ["Smtp:From"] = from,
            [PublicUrl.Setting] = publicUrl,
        });

        Assert.Throws<OptionsValidationException>(() => app.Services.GetRequiredService<IOptions<SmtpOptions>>().Value);
    }

    [Theory]
    [InlineData("http://localhost")]
    [InlineData("http://192.168.1.50:8080")]
    [InlineData("HTTPS://kunbord.example.com/")]
    public void ThePublicAddress_CanBeAnyWebAddress(string publicUrl)
    {
        var settings = Smtp("smtp.example.com");
        settings[PublicUrl.Setting] = publicUrl;
        using var app = Build(settings: settings);

        Assert.True(app.Services.GetRequiredService<IOptions<SmtpOptions>>().Value.IsConfigured);
    }

    [Theory]
    [InlineData("Development", "re_key", typeof(ResendEmailSender), true)]
    [InlineData("Production", "re_key", typeof(ResendEmailSender), true)]
    [InlineData("Development", " ", typeof(LogEmailSender), false)]
    [InlineData("Production", "", typeof(DisabledEmailSender), false)]
    public void Resend_SendsAndRequiresConfirmation_OnlyWithAKey(string environment, string apiKey, Type sender, bool required)
    {
        using var app = Build(environment, Resend(apiKey));

        Assert.IsType(sender, app.Services.GetRequiredService<IEmailSender>());
        Assert.Equal(required, app.Services.GetRequiredService<IOptions<IdentityOptions>>().Value.SignIn.RequireConfirmedEmail);
    }

    [Theory]
    [InlineData(null, "https://kunbord.example.com", null)]
    [InlineData("not an address", "https://kunbord.example.com", null)]
    [InlineData("kunbord@example.com", null, null)]
    [InlineData("kunbord@example.com", "not an address", null)]
    [InlineData("kunbord@example.com", "localhost:3000", null)]
    [InlineData("kunbord@example.com", "https://kunbord.example.com", "smtp.example.com")]
    public void Resend_NeedsASender_ThePublicAddress_AndNoSmtpServer(string? from, string? publicUrl, string? smtpHost)
    {
        using var app = Build(settings: new()
        {
            [ResendOptions.ApiKeySetting] = "re_key",
            [ResendOptions.FromSetting] = from,
            [PublicUrl.Setting] = publicUrl,
            ["Smtp:Host"] = smtpHost,
            ["Smtp:From"] = "Kunbord <kunbord@example.com>",
        });

        Assert.Throws<OptionsValidationException>(() => app.Services.GetRequiredService<IOptions<ResendOptions>>().Value);
    }

    [Fact]
    public void ResendClient_NamesItself_WhichResendRequires()
    {
        using var app = Build(settings: Resend("re_key"));

        using var client = app.Services.GetRequiredService<IHttpClientFactory>().CreateClient(ResendEmailSender.ClientName);

        Assert.Equal(new Uri("https://api.resend.com/"), client.BaseAddress);
        Assert.NotEmpty(client.DefaultRequestHeaders.UserAgent);
    }

    private static WebApplication Build(string environment = "Development", Dictionary<string, string?>? settings = null)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration.AddInMemoryCollection(settings ?? new());
        // The user store and the background sender need these registered; nothing here opens a connection or encrypts.
        builder.Services.AddDbContext<DataContext>(options => options.UseNpgsql("Host=localhost"));
        builder.Services.AddSingleton<ICryptoService, CryptoService>();
        builder.Services.AddSingleton<StartupReadiness>();
        builder.AddKunbordEmail().AddKunbordAuth();
        return builder.Build();
    }

    /// <summary>A complete SMTP setup with <paramref name="host"/>, or none.</summary>
    private static Dictionary<string, string?> Smtp(string? host) => host is null
        ? new()
        : new()
        {
            ["Smtp:Host"] = host,
            ["Smtp:From"] = "Kunbord <kunbord@example.com>",
            [PublicUrl.Setting] = "https://kunbord.example.com",
        };

    /// <summary>A complete Resend setup with <paramref name="apiKey"/>; a blank key leaves it off.</summary>
    private static Dictionary<string, string?> Resend(string apiKey) => new()
    {
        [ResendOptions.ApiKeySetting] = apiKey,
        [ResendOptions.FromSetting] = "Kunbord <kunbord@example.com>",
        [PublicUrl.Setting] = "https://kunbord.example.com",
    };
}
