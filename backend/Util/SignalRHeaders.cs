namespace backend.Util;

public static class SignalRHeaders
{
    public const string ConnectionId = "X-Kunbord-SignalR-ConnectionId";

    /// <summary>SignalR connection ids are short opaque strings; ignore malformed headers.</summary>
    public const int MaxConnectionIdLength = 128;

    public static bool TryParseConnectionId(string? value, out string? connectionId)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Length > MaxConnectionIdLength)
        {
            connectionId = null;
            return false;
        }

        connectionId = value;
        return true;
    }
}
