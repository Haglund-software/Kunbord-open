using System.Net.Sockets;
using MailKit.Net.Smtp;
using MailKit.Security;

namespace backend.Services;

/// <summary>What a failure to send an email means for that email.</summary>
public enum EmailFailure
{
    /// <summary>
    /// May pass: the connection broke or timed out, or the server says to try later.
    /// </summary>
    Temporary,

    /// <summary>
    /// Fails the same way until someone changes something: the recipient's address, or a setting such as the password, the
    /// sender or the API key. Servers answer both alike, so it never proves that the address is bad.
    /// </summary>
    Permanent,
}

/// <summary>Sorts what an <see cref="IEmailSender"/> throws, so that nothing else has to know the mail providers.</summary>
public static class EmailFailures
{
    /// <summary>
    /// From SMTP, a 4xx answer is temporary, also to the login, and so is a connection that breaks during the TLS handshake.
    /// From an HTTP API, 429, 5xx, and 409 while an earlier attempt with the same idempotency key is still running are.
    /// </summary>
    public static EmailFailure Of(Exception exception) => exception switch
    {
        SmtpCommandException command when (int)command.StatusCode < 500 => EmailFailure.Temporary,
        AuthenticationException { InnerException: SmtpCommandException answer } => Of(answer),
        // Wraps whatever went wrong in the handshake: a broken connection may pass, an untrusted certificate doesn't.
        SslHandshakeException { InnerException: Exception inner } => Of(inner),
        // No status: the request never got an answer.
        HttpRequestException http when (int?)http.StatusCode is null or 409 or 429 or >= 500 => EmailFailure.Temporary,
        SmtpProtocolException or IOException or SocketException or TimeoutException or OperationCanceledException =>
            EmailFailure.Temporary,
        _ => EmailFailure.Permanent,
    };

    /// <summary>
    /// The wait before the next attempt at an email that failed this many times in a row: <paramref name="first"/>, and twice
    /// as long each time. At most a day, or an hour when the failure may pass, so that emails don't stay away long after an
    /// outage is over.
    /// </summary>
    public static TimeSpan WaitAfter(EmailFailure failure, int failures, TimeSpan first)
    {
        var longest = TimeSpan.FromHours(failure == EmailFailure.Temporary ? 1 : 24);
        // In hours and not as a TimeSpan, which overflows after enough failures.
        var hours = first.TotalHours * Math.Pow(2, failures - 1);
        return hours < longest.TotalHours ? TimeSpan.FromHours(hours) : longest;
    }
}
