using System.Security.Claims;
using Microsoft.AspNetCore.SignalR;

namespace backend.Util;

/// <summary>
/// The signed-in user's Kunbord id (<see cref="backend.Models.User.Id"/>), read from the id claim the authentication
/// middleware puts on the request. Null when the request is not signed in.
/// </summary>
public static class CurrentUser
{
    /// <summary>Where <see cref="backend.SignalR.UserAuthFilter"/> keeps a hub connection's user id.</summary>
    public const string ItemsKey = "KunbordUserId";

    public static Guid? TryGet(HttpContext? httpContext) => FromPrincipal(httpContext?.User);

    public static Guid? TryGet(HubCallerContext context)
    {
        if (context.Items.TryGetValue(ItemsKey, out var value) && value is Guid userId)
            return userId;
        return FromPrincipal(context.User);
    }

    private static Guid? FromPrincipal(ClaimsPrincipal? user) =>
        user?.Identity?.IsAuthenticated == true
        && Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)
            ? userId
            : null;
}
