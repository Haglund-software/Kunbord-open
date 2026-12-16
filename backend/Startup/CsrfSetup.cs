namespace backend.Startup;

public static class CsrfSetup
{
    /// <summary>
    /// Every request that changes something must carry this header (any value). A form or link on another site
    /// cannot add a custom header, and a script there can only with CORS permission, which other sites do not get.
    /// </summary>
    public const string HeaderName = "X-Kunbord-Request";

    public const string MissingHeaderCode = "csrf_header_missing";

    /// <summary>
    /// Refuses POST, PUT, PATCH and DELETE requests without <see cref="HeaderName"/>. A second guard behind the
    /// <c>SameSite=Strict</c> sign-in cookie: it also covers sign-in and sign-up, which have no cookie yet, and a
    /// sibling subdomain that counts as the same site. Register it after CORS, so a refusal still carries CORS headers
    /// and the frontend can read it.
    /// </summary>
    public static WebApplication UseKunbordCsrfCheck(this WebApplication app)
    {
        app.Use(async (context, next) =>
        {
            if (ChangesState(context.Request.Method) && !context.Request.Headers.ContainsKey(HeaderName))
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                await context.Response.WriteAsJsonAsync(new
                {
                    error = $"The {HeaderName} header is required.",
                    code = MissingHeaderCode,
                });
                return;
            }

            await next(context);
        });

        return app;
    }

    internal static bool ChangesState(string method) =>
        !(HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method) || HttpMethods.IsTrace(method));
}
