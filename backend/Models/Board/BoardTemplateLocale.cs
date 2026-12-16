using System.Text.Json.Serialization;

namespace backend.Models;

public enum BoardTemplateLocale
{
    [JsonStringEnumMemberName("en")]
    En,

    [JsonStringEnumMemberName("no")]
    No,
}
