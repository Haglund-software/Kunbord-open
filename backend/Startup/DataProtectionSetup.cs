using backend.Data;
using backend.Services;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.Extensions.Options;

namespace backend.Startup;

public static class DataProtectionSetup
{
    /// <summary>Shared by every instance of the backend, so they all read each other's cookies and links.</summary>
    public const string ApplicationName = "Kunbord";

    /// <summary>
    /// The keys that sign sign-in cookies and reset links live in the database, so a restart or a second replica does
    /// not sign everyone out. Each key's secret is encrypted with the master key (<see cref="MasterKeyXmlEncryptor"/>),
    /// so a database dump alone cannot forge a sign-in.
    /// </summary>
    public static WebApplicationBuilder AddKunbordDataProtection(this WebApplicationBuilder builder)
    {
        builder.Services.AddDataProtection()
            .SetApplicationName(ApplicationName)
            .PersistKeysToDbContext<DataContext>();

        builder.Services.AddSingleton<IConfigureOptions<KeyManagementOptions>>(services =>
            new ConfigureOptions<KeyManagementOptions>(options =>
                options.XmlEncryptor = new MasterKeyXmlEncryptor(services.GetRequiredService<ICryptoService>())));

        return builder;
    }
}
