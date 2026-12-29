using backend.Util;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers;

public abstract class KunbordController : ControllerBase
{
    /// <summary>Set by the auth middleware; null when the request is unauthenticated.</summary>
    protected Guid? CurrentUserId => Util.CurrentUser.TryGet(HttpContext);

    /// <summary>403 with the reason, and a code the app can act on.</summary>
    protected ObjectResult Forbidden(string error, string code) =>
        StatusCode(StatusCodes.Status403Forbidden, new { error, code });

    /// <summary>Caller SignalR connection id; used to skip redundant realtime invalidation for the mutator.</summary>
    protected string? SignalRConnectionIdToExclude
    {
        get
        {
            if (!Request.Headers.TryGetValue(SignalRHeaders.ConnectionId, out var value))
                return null;
            return SignalRHeaders.TryParseConnectionId(value.ToString(), out var id) ? id : null;
        }
    }
}
