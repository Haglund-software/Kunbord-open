using System.Diagnostics;
using OpenTelemetry;
using OpenTelemetry.Logs;

namespace backend.Startup;

/// <summary>
/// Removes what could identify a person or a workspace from each span before it is exported: IP addresses, user
/// agents, query strings (where most workspace ids are), request paths (some hold ids) and request or response
/// headers. Runs when the span ends, after the instrumentation has set all its tags.
/// </summary>
internal sealed class TelemetrySpanScrubber : BaseProcessor<Activity>
{
    internal static readonly string[] RemovedTags =
    [
        "url.query",
        "client.address",
        "client.port",
        "network.peer.address",
        "network.peer.port",
        "user_agent.original",
        "enduser.id",
    ];

    private const string RequestHeaderPrefix = "http.request.header.";
    private const string ResponseHeaderPrefix = "http.response.header.";

    public override void OnEnd(Activity data)
    {
        foreach (var key in RemovedTags)
            data.SetTag(key, null);

        // Headers are only recorded when the instrumentation is told to; drop them if that ever changes.
        List<string>? headers = null;
        foreach (var tag in data.TagObjects)
        {
            if (tag.Key.StartsWith(RequestHeaderPrefix, StringComparison.Ordinal)
                || tag.Key.StartsWith(ResponseHeaderPrefix, StringComparison.Ordinal))
                (headers ??= []).Add(tag.Key);
        }
        if (headers is not null)
        {
            foreach (var key in headers)
                data.SetTag(key, null);
        }

        // Incoming requests: the route pattern (/api/workspace/{id}) instead of the real path. A request that
        // matched no route keeps no path at all (setting null removes the tag).
        if (data.GetTagItem("url.path") is not null)
            data.SetTag("url.path", data.GetTagItem("http.route") as string);

        // Outgoing calls: only the host. Paths to other services can hold user or account ids.
        if (data.GetTagItem("url.full") is string full && Uri.TryCreate(full, UriKind.Absolute, out var uri))
            data.SetTag("url.full", uri.GetLeftPart(UriPartial.Authority));
    }
}

/// <summary>
/// Drops log fields that could identify a person or a workspace: every field named like an id (UserId,
/// WorkspaceId, OwnerId, SubscriptionId, the cache's operation ids, ...) and request paths, query strings and cache
/// keys. The message template stays, so the log line still says what happened. The console keeps the full line.
/// </summary>
internal sealed class TelemetryLogScrubber : BaseProcessor<LogRecord>
{
    private static readonly HashSet<string> RemovedFields = new(StringComparer.Ordinal)
    {
        "Path",
        "Query",
        "Key",
        "CacheKey",
    };

    public override void OnEnd(LogRecord data)
    {
        var attributes = data.Attributes;
        if (attributes is null || attributes.Count == 0)
            return;

        List<KeyValuePair<string, object?>>? kept = null;
        for (var i = 0; i < attributes.Count; i++)
        {
            if (IsRemoved(attributes[i].Key))
            {
                kept ??= [.. attributes.Take(i)];
                continue;
            }
            kept?.Add(attributes[i]);
        }

        if (kept is not null)
            data.Attributes = kept;
    }

    internal static bool IsRemoved(string field) =>
        field.EndsWith("Id", StringComparison.Ordinal)
        || field.EndsWith("Ids", StringComparison.Ordinal)
        || RemovedFields.Contains(field);
}
