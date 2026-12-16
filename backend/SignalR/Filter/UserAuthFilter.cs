using backend.Util;
using Microsoft.AspNetCore.SignalR;

namespace backend.SignalR;

public class UserAuthFilter : IHubFilter
{
    public Task OnConnectedAsync(HubLifetimeContext context, Func<HubLifetimeContext, Task> next)
    {
        var userId = CurrentUser.TryGet(context.Context.GetHttpContext());
        if (userId == null)
            throw new HubException("User not found");
        context.Context.Items[CurrentUser.ItemsKey] = userId;
        return next(context);
    }
}
