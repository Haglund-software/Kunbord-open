using System.Net.Sockets;
using MailKit.Net.Smtp;

namespace backend.Services;

/// <summary>What a failure to send an email means for that email.</summary>
public enum EmailFailure
{
    /// <summary>
    /// May pass: the connection broke or timed out, or the server says to try later.
    /// </summary>
    Temporary,

    /// <summary>The server will never take this email.</summary>
    Refused,

    /// <summary>
    /// Fails the same way until someone changes something, such as a refused password, sender or API key.
    /// </summary>
    Permanent,
}

/// <summary>Sorts what an <see cref="IEmailSender"/> throws, so that nothing else has to know the mail providers.</summary>
public static class EmailFailures
{
    /// <summary>
    /// From SMTP, a 4xx answer is temporary, and a 5xx answer about the recipient or the message is a refusal. From an
    /// HTTP API, 429, 5xx, and 409 while an earlier attempt with the same idempotency key is still running are
    /// temporary. It never counts as a refusal there: Resend answers a bad address and a wrong setting alike.
    /// </summary>
    public static EmailFailure Of(Exception exception) => exception switch
    {
        SmtpCommandException command when (int)command.StatusCode < 500 => EmailFailure.Temporary,
        SmtpCommandException { ErrorCode: SmtpErrorCode.RecipientNotAccepted or SmtpErrorCode.MessageNotAccepted } =>
            EmailFailure.Refused,
        // No status: the request never got an answer.
        HttpRequestException http when (int?)http.StatusCode is null or 409 or 429 or >= 500 => EmailFailure.Temporary,
        SmtpProtocolException or IOException or SocketException or TimeoutException or OperationCanceledException =>
            EmailFailure.Temporary,
        _ => EmailFailure.Permanent,
    };
}
