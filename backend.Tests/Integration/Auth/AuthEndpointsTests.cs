using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Authorization;
using backend.Data;
using backend.Features;
using backend.Models;
using backend.Services;
using backend.Tests.Integration.Fixtures;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Xunit;

namespace backend.Tests.Integration.Auth;

/// <summary>
/// Sign-up, sign-in and account changes through the real session cookie: these clients send no test-user header.
/// The tests share one database, so a test that needs an instance without an Owner takes the role away first.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
[Trait("Category", "Integration")]
public class AuthEndpointsTests(PostgresIntegrationFixture fixture)
{
    private const string Password = "correct horse battery";
    private const string NewPassword = "another long passphrase";
    private const string WrongPassword = "not the password at all";
    private const string EmailChanged = "The email address of your Kunbord account was changed";
    private const string PasswordChanged = "Your Kunbord password was changed";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task TheFirstAccount_BecomesOwner_AndLaterOnesMembers()
    {
        await RemoveOwnerAsync();
        Assert.True((await ConfigAsync(fixture.Factory)).NeedsOwner);

        var email = NewEmail();
        using var first = fixture.Factory.CreateClient();
        var owner = await RegisterAsync(first, email);
        Assert.Equal(InstanceRoles.Owner, owner.Role);
        Assert.False(owner.EmailConfirmationRequired);
        // The Owner may do everything, also what a new account can't yet.
        Assert.Equal(
            new SessionDto(
                true, owner.UserId, "a****@example.com", false, InstanceRoles.Owner,
                AiEnabled: true, CanUseAi: true, CanCreateWorkspaces: true),
            await SessionAsync(first));

        using var second = fixture.Factory.CreateClient();
        Assert.Equal(InstanceRoles.Member, (await RegisterAsync(second, NewEmail())).Role);
        Assert.False((await ConfigAsync(fixture.Factory)).NeedsOwner);
    }

    [Fact]
    public async Task ConcurrentFirstSignUps_MakeOneOwner()
    {
        await RemoveOwnerAsync();
        var clients = Enumerable.Range(0, 5).Select(_ => fixture.Factory.CreateClient()).ToList();
        try
        {
            var registered = await Task.WhenAll(clients.Select(client => RegisterAsync(client, NewEmail())));

            Assert.Single(registered, r => r.Role == InstanceRoles.Owner);
            Assert.Equal(4, registered.Count(r => r.Role == InstanceRoles.Member));
        }
        finally
        {
            clients.ForEach(client => client.Dispose());
        }
    }

    [Fact]
    public async Task ConcurrentFirstSignUps_WhenInviteOnly_LetOnlyTheOwnerInWithoutAnInvite()
    {
        await using var factory = FactoryWith(RegistrationMode.InviteOnly);
        await RemoveOwnerAsync();
        var clients = Enumerable.Range(0, 5).Select(_ => factory.CreateClient()).ToList();
        try
        {
            var responses = await Task.WhenAll(clients.Select(client => PostRegisterAsync(client, NewEmail())));

            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Created);
            foreach (var refused in responses.Where(r => r.StatusCode != HttpStatusCode.Created))
                await AssertErrorAsync(refused, HttpStatusCode.Forbidden, "invite_required");
            Assert.Equal(1, await CountOwnersAsync());
        }
        finally
        {
            clients.ForEach(client => client.Dispose());
        }
    }

    [Fact]
    public async Task InviteOnly_SignUp_NeedsAnInviteLinkThatStillWorks()
    {
        await EnsureOwnerAsync();
        await using var factory = FactoryWith(RegistrationMode.InviteOnly);
        var invite = await CreateInviteAsync();
        using var client = factory.CreateClient();

        await AssertErrorAsync(await PostRegisterAsync(client, NewEmail()), HttpStatusCode.Forbidden, "invite_required");
        await AssertErrorAsync(
            await PostRegisterAsync(client, NewEmail(), invite.Id, "not the invite token"),
            HttpStatusCode.Forbidden,
            "invite_invalid");

        var created = await PostRegisterAsync(client, NewEmail(), invite.Id, invite.Hash);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var joined = await client.PostAsJsonAsync(
            "/api/workspaceinvite/join", new JoinWorkspaceInviteRequest { Id = invite.Id, Hash = invite.Hash }, Ct);
        Assert.True(joined.IsSuccessStatusCode, $"Joining failed with {joined.StatusCode}");

        // Joining used the link up, so it lets no one else sign up.
        using var other = factory.CreateClient();
        await AssertErrorAsync(
            await PostRegisterAsync(other, NewEmail(), invite.Id, invite.Hash), HttpStatusCode.Forbidden, "invite_invalid");
    }

    [Fact]
    public async Task ClosedSignUp_StillLetsTheFirstAccountIn()
    {
        await using var factory = FactoryWith(RegistrationMode.Closed);
        await RemoveOwnerAsync();

        using var first = factory.CreateClient();
        Assert.Equal(InstanceRoles.Owner, (await RegisterAsync(first, NewEmail())).Role);

        using var next = factory.CreateClient();
        await AssertErrorAsync(await PostRegisterAsync(next, NewEmail()), HttpStatusCode.Forbidden, "registration_closed");
        Assert.Equal(RegistrationMode.Closed, (await ConfigAsync(factory)).Registration);
    }

    [Fact]
    public async Task SignUp_RefusesAShortPassword_AndATakenEmail()
    {
        using var client = fixture.Factory.CreateClient();

        var tooShort = await AssertErrorAsync(
            await PostRegisterAsync(client, NewEmail(), password: "elevenchars"), HttpStatusCode.BadRequest, "registration_failed");
        Assert.Contains(
            tooShort.GetProperty("errors").EnumerateArray(),
            e => e.GetString() == nameof(IdentityErrorDescriber.PasswordTooShort));

        var email = await RegisterSignedOutAsync();
        await AssertErrorAsync(
            await PostRegisterAsync(client, email.ToUpperInvariant()), HttpStatusCode.BadRequest, "registration_failed");
    }

    /// <summary>
    /// The address in it gets the emails, so it would be a second account for one mailbox, and whoever signs up would choose
    /// the name the email is addressed to.
    /// </summary>
    [Theory]
    [InlineData("Your account is locked <{0}>")]
    [InlineData("<{0}>")]
    public async Task SignUp_RefusesAnEmailWithMoreAroundTheAddress(string format)
    {
        var email = await RegisterSignedOutAsync();
        using var client = fixture.Factory.CreateClient();

        var response = await PostRegisterAsync(client, string.Format(format, email));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task SignUp_SavesTheUsername_AsTheProfile()
    {
        using var client = fixture.Factory.CreateClient();
        var username = NewUsername();

        var registered = await RegisterAsync(client, NewEmail(), username);

        var profile = await client.GetFromJsonAsync<UserInfoDto>("/api/user/info", Ct);
        Assert.Equal(registered.UserId, profile!.Id);
        Assert.Equal(username, profile.Username);
    }

    [Fact]
    public async Task SignUp_RefusesAMissingOrTakenUsername_WithoutCreatingTheAccount()
    {
        using var client = fixture.Factory.CreateClient();
        using var other = fixture.Factory.CreateClient();
        var taken = NewUsername();
        await RegisterAsync(other, NewEmail(), taken);

        var blankEmail = NewEmail();
        Assert.Equal(HttpStatusCode.BadRequest, (await PostRegisterAsync(client, blankEmail, username: "   ")).StatusCode);
        var takenEmail = NewEmail();
        await AssertErrorAsync(
            await PostRegisterAsync(client, takenEmail, username: taken), HttpStatusCode.BadRequest, "username_taken");

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
        Assert.Null(await users.FindByEmailAsync(blankEmail));
        Assert.Null(await users.FindByEmailAsync(takenEmail));
        Assert.False((await SessionAsync(client)).SignedIn);
    }

    [Fact]
    public async Task SignIn_AnswersAnUnknownEmailAndAWrongPasswordAlike()
    {
        var email = await RegisterSignedOutAsync();
        using var client = fixture.Factory.CreateClient();

        await AssertErrorAsync(await PostLoginAsync(client, NewEmail(), Password), HttpStatusCode.BadRequest, "invalid_credentials");
        await AssertErrorAsync(await PostLoginAsync(client, email, WrongPassword), HttpStatusCode.BadRequest, "invalid_credentials");

        Assert.Equal(HttpStatusCode.OK, (await PostLoginAsync(client, email.ToUpperInvariant(), Password)).StatusCode);
        Assert.True((await SessionAsync(client)).SignedIn);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/workspace", Ct)).StatusCode);
    }

    [Fact]
    public async Task FiveWrongPasswords_LockTheAccount_UntilItsPasswordIsReset()
    {
        var email = await RegisterSignedOutAsync();
        using var client = fixture.Factory.CreateClient();

        for (var attempt = 1; attempt < 5; attempt++)
            await AssertErrorAsync(await PostLoginAsync(client, email, WrongPassword), HttpStatusCode.BadRequest, "invalid_credentials");
        await AssertErrorAsync(await PostLoginAsync(client, email, WrongPassword), HttpStatusCode.TooManyRequests, "locked_out");
        await AssertErrorAsync(await PostLoginAsync(client, email, Password), HttpStatusCode.TooManyRequests, "locked_out");

        Assert.Equal(HttpStatusCode.NoContent, (await PostForgotPasswordAsync(client, email)).StatusCode);
        var (userId, code) = LinkParameters((await Emails(fixture.Factory).WaitForAsync(email, "reset-password"))[^1]);
        Assert.Equal(HttpStatusCode.NoContent, (await PostResetPasswordAsync(client, userId, code, NewPassword)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await PostLoginAsync(client, email, NewPassword)).StatusCode);
    }

    [Fact]
    public async Task FiveWrongPasswordsAtOnce_AllCount_AndLockTheAccount()
    {
        var email = await RegisterSignedOutAsync();
        using var client = fixture.Factory.CreateClient();

        await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => PostLoginAsync(client, email, WrongPassword)));

        await AssertErrorAsync(await PostLoginAsync(client, email, Password), HttpStatusCode.TooManyRequests, "locked_out");
    }

    [Fact]
    public async Task PasswordReset_WorksOnce_FromTheEmailedLink()
    {
        var email = await RegisterSignedOutAsync();
        using var client = fixture.Factory.CreateClient();

        Assert.Equal(HttpStatusCode.NoContent, (await PostForgotPasswordAsync(client, email, "no")).StatusCode);
        var sent = Assert.Single(await Emails(fixture.Factory).WaitForAsync(email, "reset-password"));
        Assert.EndsWith("&language=no", sent.Link);
        Assert.DoesNotContain(email.Split('@')[0], sent.Link);
        var (userId, code) = LinkParameters(sent);

        await AssertErrorAsync(await PostResetPasswordAsync(client, userId, code, "too short"), HttpStatusCode.BadRequest, "invalid_password");
        await AssertErrorAsync(await PostResetPasswordAsync(client, userId, "bm90IGEgdG9rZW4", NewPassword), HttpStatusCode.BadRequest, "invalid_link");
        await AssertErrorAsync(await PostResetPasswordAsync(client, Guid.NewGuid(), code, NewPassword), HttpStatusCode.BadRequest, "invalid_link");
        Assert.Equal(HttpStatusCode.NoContent, (await PostResetPasswordAsync(client, userId, code, NewPassword)).StatusCode);

        await AssertErrorAsync(await PostLoginAsync(client, email, Password), HttpStatusCode.BadRequest, "invalid_credentials");
        Assert.Equal(HttpStatusCode.OK, (await PostLoginAsync(client, email, NewPassword)).StatusCode);
        // The new password changed the account's security stamp, which the link was tied to.
        await AssertErrorAsync(
            await PostResetPasswordAsync(client, userId, code, "a third long passphrase"), HttpStatusCode.BadRequest, "invalid_link");
    }

    [Fact]
    public async Task ForgotPassword_ForAnUnknownEmail_AnswersTheSame_AndSendsNothing()
    {
        var unknown = NewEmail();
        var known = await RegisterSignedOutAsync();
        using var client = fixture.Factory.CreateClient();

        Assert.Equal(HttpStatusCode.NoContent, (await PostForgotPasswordAsync(client, unknown)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await PostForgotPasswordAsync(client, known)).StatusCode);

        // Emails go out in the order they were queued: once the second is out, the first would be too.
        await Emails(fixture.Factory).WaitForAsync(known, "reset-password");
        Assert.Empty(Emails(fixture.Factory).SentTo(unknown));
    }

    [Fact]
    public async Task WhenEmailMustBeConfirmed_SignInWaitsForTheLink()
    {
        await using var factory = fixture.Factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.PostConfigure<IdentityOptions>(options => options.SignIn.RequireConfirmedEmail = true)));
        var email = NewEmail();
        using var client = factory.CreateClient();

        var registered = await RegisterAsync(client, email);
        Assert.True(registered.EmailConfirmationRequired);
        Assert.False((await SessionAsync(client)).SignedIn);
        Assert.True((await ConfigAsync(factory)).EmailConfirmationRequired);

        // Only the right password learns that the email is unconfirmed.
        await AssertErrorAsync(await PostLoginAsync(client, email, WrongPassword), HttpStatusCode.BadRequest, "invalid_credentials");
        await AssertErrorAsync(await PostLoginAsync(client, email, Password), HttpStatusCode.Forbidden, "email_not_confirmed");

        // An unconfirmed address gets no reset link, but can ask for the confirmation again.
        Assert.Equal(HttpStatusCode.NoContent, (await PostForgotPasswordAsync(client, email)).StatusCode);
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await client.PostAsJsonAsync("/api/auth/resend-confirmation", new { email }, Ct)).StatusCode);
        // Emails go out in order, so a reset link would have arrived before the second confirmation.
        var sent = await Emails(factory).WaitForAsync(email, "confirm-email", count: 2);
        Assert.Equal(2, Emails(factory).SentTo(email).Count);

        await AssertErrorAsync(
            await client.PostAsJsonAsync("/api/auth/confirm-email", new { userId = registered.UserId, code = "bm90IGEgdG9rZW4" }, Ct),
            HttpStatusCode.BadRequest,
            "invalid_link");
        var (userId, code) = LinkParameters(sent[^1]);
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await client.PostAsJsonAsync("/api/auth/confirm-email", new { userId, code }, Ct)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await PostLoginAsync(client, email, Password)).StatusCode);
        Assert.True((await SessionAsync(client)).EmailConfirmed);
    }

    [Fact]
    public async Task ChangingThePassword_SignsOutOtherDevices_ButNotThisOne()
    {
        var email = NewEmail();
        using var thisDevice = fixture.Factory.CreateClient();
        await RegisterAsync(thisDevice, email);
        using var otherDevice = fixture.Factory.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await PostLoginAsync(otherDevice, email, Password)).StatusCode);

        await AssertErrorAsync(await PostChangePasswordAsync(thisDevice, WrongPassword), HttpStatusCode.BadRequest, "wrong_password");
        Assert.Equal(HttpStatusCode.NoContent, (await PostChangePasswordAsync(thisDevice, Password)).StatusCode);

        Assert.True((await SessionAsync(thisDevice)).SignedIn);
        Assert.Equal(HttpStatusCode.OK, (await thisDevice.GetAsync("/api/workspace", Ct)).StatusCode);
        Assert.False((await SessionAsync(otherDevice)).SignedIn);
        Assert.Equal(HttpStatusCode.Unauthorized, (await otherDevice.GetAsync("/api/workspace", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PostLoginAsync(otherDevice, email, NewPassword)).StatusCode);
    }

    [Fact]
    public async Task ChangingTheEmail_WaitsForTheLinkSentToTheNewAddress()
    {
        var oldEmail = NewEmail();
        var newEmail = NewEmail();
        var takenEmail = await RegisterSignedOutAsync();
        using var client = fixture.Factory.CreateClient();
        await RegisterAsync(client, oldEmail);

        await AssertErrorAsync(await PostChangeEmailAsync(client, newEmail, WrongPassword), HttpStatusCode.BadRequest, "wrong_password");
        await AssertErrorAsync(await PostChangeEmailAsync(client, oldEmail.ToUpperInvariant(), Password), HttpStatusCode.BadRequest, "email_unchanged");
        await AssertErrorAsync(await PostChangeEmailAsync(client, takenEmail, Password), HttpStatusCode.Conflict, "email_taken");

        var requested = await PostChangeEmailAsync(client, newEmail, Password);
        Assert.Equal(HttpStatusCode.OK, requested.StatusCode);
        Assert.True((await requested.Content.ReadFromJsonAsync<ChangeEmailResponse>(Ct))!.ConfirmationSent);
        Assert.Equal(oldEmail, await RevealEmailAsync(client));
        Assert.DoesNotContain(Emails(fixture.Factory).SentTo(oldEmail), e => e.Subject == EmailChanged);

        var (userId, code) = LinkParameters(Assert.Single(await Emails(fixture.Factory).WaitForAsync(newEmail, "confirm-email-change")));
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await client.PostAsJsonAsync("/api/auth/confirm-email-change", new { userId, code }, Ct)).StatusCode);

        var session = await SessionAsync(client);
        Assert.Equal(newEmail, await RevealEmailAsync(client));
        Assert.True(session.EmailConfirmed);
        await AssertErrorAsync(
            await client.PostAsJsonAsync("/api/auth/confirm-email-change", new { userId, code }, Ct),
            HttpStatusCode.BadRequest,
            "invalid_link");
        await AssertErrorAsync(await PostLoginAsync(client, oldEmail, Password), HttpStatusCode.BadRequest, "invalid_credentials");
        Assert.Equal(HttpStatusCode.OK, (await PostLoginAsync(client, newEmail, Password)).StatusCode);

        // The old address hears about it, once, and not where the account is now.
        var notice = Assert.Single(await Emails(fixture.Factory).WaitForSubjectAsync(oldEmail, EmailChanged));
        Assert.DoesNotContain(newEmail, notice.Text);
        Assert.DoesNotContain(Emails(fixture.Factory).SentTo(newEmail), e => e.Subject == EmailChanged);
    }

    /// <summary>The failures were at the old address, and the wait after them can be a day.</summary>
    [Fact]
    public async Task ChangingTheEmail_EndsThatPersonsWaitForNotificationEmails()
    {
        using var client = fixture.Factory.CreateClient();
        using var someoneElse = fixture.Factory.CreateClient();
        await RegisterAsync(client, NewEmail());
        await RegisterAsync(someoneElse, NewEmail());
        Guid[] own = [await NewWaitingWorkspaceAsync(client, "First"), await NewWaitingWorkspaceAsync(client, "Second")];
        var other = await NewWaitingWorkspaceAsync(someoneElse, "Other");

        var newEmail = NewEmail();
        Assert.Equal(HttpStatusCode.OK, (await PostChangeEmailAsync(client, newEmail, Password)).StatusCode);
        // Until the link is opened, the emails still go to the old address.
        Assert.Equal([own[0], own[1], other], await WaitingAsync());

        var (userId, code) = LinkParameters(Assert.Single(await Emails(fixture.Factory).WaitForAsync(newEmail, "confirm-email-change")));
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await client.PostAsJsonAsync("/api/auth/confirm-email-change", new { userId, code }, Ct)).StatusCode);
        Assert.Equal([other], await WaitingAsync());

        async Task<Guid> NewWaitingWorkspaceAsync(HttpClient person, string name)
        {
            var created = await person.PostAsJsonAsync(
                "/api/workspace", new CreateWorkspaceRequest { Name = name, Publicity = WorkspacePublicity.Shared }, Ct);
            created.EnsureSuccessStatusCode();
            var workspaceId = (await created.Content.ReadFromJsonAsync<WorkspaceDto>(Ct))!.Id;
            await using var scope = fixture.Factory.Services.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<DataContext>().WorkspaceAccesses
                .Where(wa => wa.WorkspaceId == workspaceId)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(wa => wa.EmailInterval, EmailNotificationInterval.Hourly)
                    .SetProperty(wa => wa.LastNotificationEmailAt, DateTime.UtcNow)
                    .SetProperty(wa => wa.FailedEmails, (short)7)
                    .SetProperty(wa => wa.RetryEmailAt, DateTime.UtcNow.AddHours(23)), Ct);
            return workspaceId;
        }

        async Task<List<Guid>> WaitingAsync()
        {
            Guid[] all = [.. own, other];
            await using var scope = fixture.Factory.Services.CreateAsyncScope();
            var waiting = await scope.ServiceProvider.GetRequiredService<DataContext>().WorkspaceAccesses
                .Where(wa => all.Contains(wa.WorkspaceId) && (wa.FailedEmails > 0 || wa.RetryEmailAt != null))
                .Select(wa => wa.WorkspaceId)
                .ToListAsync(Ct);
            return [.. all.Where(waiting.Contains)];
        }
    }

    [Fact]
    public async Task ChangingTheEmail_RefusesOneWithMoreAroundTheAddress()
    {
        var takenEmail = await RegisterSignedOutAsync();
        using var client = fixture.Factory.CreateClient();
        await RegisterAsync(client, NewEmail());

        var response = await PostChangeEmailAsync(client, $"Your account is locked <{takenEmail}>", Password);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    /// <summary>Once the change is done, the owner can't sign in or reset the password with the address they know.</summary>
    [Fact]
    public async Task AskingToChangeTheEmail_IsReportedToTheAddressTheAccountHas_WhileItCanStillBeStopped()
    {
        var oldEmail = NewEmail();
        var newEmail = NewEmail();
        using var client = fixture.Factory.CreateClient();
        await RegisterAsync(client, oldEmail);

        Assert.Equal(HttpStatusCode.OK, (await PostChangeEmailAsync(client, newEmail, Password)).StatusCode);

        var notice = Assert.Single(await Emails(fixture.Factory).WaitForAsync(
            oldEmail, "notice about the request", e => e.Link?.Contains("/confirm-email?") != true));
        Assert.DoesNotContain(newEmail, notice.Text);
        // A new password makes the link in the other email stop working.
        Assert.Contains("/forgot-password?", notice.Link);
    }

    /// <summary>What the notice about the request promises.</summary>
    [Fact]
    public async Task ResettingThePassword_StopsAnEmailChangeThatWaitsForItsLink()
    {
        var email = NewEmail();
        var newEmail = NewEmail();
        using var client = fixture.Factory.CreateClient();
        await RegisterAsync(client, email);
        Assert.Equal(HttpStatusCode.OK, (await PostChangeEmailAsync(client, newEmail, Password)).StatusCode);
        var change = LinkParameters(Assert.Single(await Emails(fixture.Factory).WaitForAsync(newEmail, "confirm-email-change")));

        Assert.Equal(HttpStatusCode.NoContent, (await PostForgotPasswordAsync(client, email)).StatusCode);
        var reset = LinkParameters(Assert.Single(await Emails(fixture.Factory).WaitForAsync(email, "reset-password")));
        Assert.Equal(
            HttpStatusCode.NoContent, (await PostResetPasswordAsync(client, reset.UserId, reset.Code, NewPassword)).StatusCode);

        await AssertErrorAsync(
            await client.PostAsJsonAsync(
                "/api/auth/confirm-email-change", new { userId = change.UserId, code = change.Code }, Ct),
            HttpStatusCode.BadRequest,
            "invalid_link");
        Assert.Equal(HttpStatusCode.OK, (await PostLoginAsync(client, email, NewPassword)).StatusCode);
    }

    /// <summary>Unlike a link, nobody can ask for this email again.</summary>
    [Fact]
    public async Task ThePasswordNotice_IsStillSent_WhenTheBackendRestarts()
    {
        var email = NewEmail();
        var sender = new FakeEmailSender { OnSend = (_, ct) => Task.Delay(TimeSpan.FromSeconds(1), ct) };
        await using (var stopped = FactoryWith(sender))
        {
            using var client = stopped.CreateClient();
            await RegisterAsync(client, email);
            Assert.Equal(HttpStatusCode.NoContent, (await PostChangePasswordAsync(client, Password)).StatusCode);
        }

        await using var restarted = FactoryWith(sender);
        restarted.StartServer();

        Assert.Single(await sender.WaitForSubjectAsync(email, PasswordChanged));
    }

    /// <summary>As above, with a mail server that is down until after the restart.</summary>
    [Fact]
    public async Task ThePasswordNotice_IsStillSent_WhenTheMailServerWasDown()
    {
        var email = NewEmail();
        var attempts = 0;
        var sender = new FakeEmailSender
        {
            OnSend = (message, _) =>
            {
                if (message.Subject == PasswordChanged)
                    Interlocked.Increment(ref attempts);
                return Task.FromException(new IOException("No connection"));
            },
        };
        await using (var stopped = FactoryWith(sender))
        {
            using var client = stopped.CreateClient();
            await RegisterAsync(client, email);
            Assert.Equal(HttpStatusCode.NoContent, (await PostChangePasswordAsync(client, Password)).StatusCode);
            for (var i = 0; i < 100 && Volatile.Read(ref attempts) == 0; i++)
                await Task.Delay(50, Ct);
            Assert.Equal(1, Volatile.Read(ref attempts));
        }

        sender.OnSend = null;
        await using var restarted = FactoryWith(sender);
        restarted.StartServer();

        Assert.Single(await sender.WaitForSubjectAsync(email, PasswordChanged));
    }

    [Fact]
    public async Task ANewPassword_IsReportedToTheAccountsAddress_EveryTime_InItsOwnLanguage()
    {
        const string subject = "Passordet ditt for Kunbord er endret";
        var email = NewEmail();
        using var client = fixture.Factory.CreateClient();
        await RegisterAsync(client, email);
        (await client.PatchAsJsonAsync("/api/userpreferences", new { locale = "no" }, Ct)).EnsureSuccessStatusCode();

        await AssertErrorAsync(await PostChangePasswordAsync(client, WrongPassword), HttpStatusCode.BadRequest, "wrong_password");
        Assert.Equal(HttpStatusCode.NoContent, (await PostChangePasswordAsync(client, Password)).StatusCode);
        Assert.EndsWith(
            "/forgot-password?language=no",
            Assert.Single(await Emails(fixture.Factory).WaitForSubjectAsync(email, subject)).Link);

        await PostForgotPasswordAsync(client, email);
        var (userId, code) = LinkParameters(Assert.Single(await Emails(fixture.Factory).WaitForAsync(email, "reset-password")));
        await AssertErrorAsync(await PostResetPasswordAsync(client, userId, code, "too short"), HttpStatusCode.BadRequest, "invalid_password");
        Assert.Equal(HttpStatusCode.NoContent, (await PostResetPasswordAsync(client, userId, code, Password)).StatusCode);

        // The same text, but not the same email: Resend and mailboxes would drop the second one otherwise.
        var notices = await Emails(fixture.Factory).WaitForSubjectAsync(email, subject, count: 2);
        Assert.Equal(2, notices.Select(notice => notice.Id).Distinct().Count());
    }

    [Fact]
    public async Task AnUnconfirmedAddress_HearsNothingAboutTheAccount_WhileConfirmingIsRequired()
    {
        await using var factory = fixture.Factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.PostConfigure<IdentityOptions>(options => options.SignIn.RequireConfirmedEmail = true)));
        var email = NewEmail();
        using var client = factory.CreateClient();
        await RegisterAsync(client, email);
        var (userId, code) = LinkParameters(Assert.Single(await Emails(factory).WaitForAsync(email, "confirm-email")));
        (await client.PostAsJsonAsync("/api/auth/confirm-email", new { userId, code }, Ct)).EnsureSuccessStatusCode();
        (await PostLoginAsync(client, email, Password)).EnsureSuccessStatusCode();

        // Someone who signed in before email was set up.
        await using (var scope = factory.Services.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<DataContext>().Users
                .Where(u => u.Id == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.EmailConfirmed, false), Ct);
        Assert.Equal(HttpStatusCode.NoContent, (await PostChangePasswordAsync(client, Password)).StatusCode);

        await AssertNoNoticeIsWaitingAsync(factory, userId);
        Assert.Single(Emails(factory).SentTo(email));
    }

    /// <summary>The notice is saved with the change, so a change that is refused must not leave one.</summary>
    [Fact]
    public async Task AChangeThatIsRefused_IsNotReported()
    {
        var email = NewEmail();
        using var client = fixture.Factory.CreateClient();
        var userId = (await RegisterAsync(client, email)).UserId;
        await Emails(fixture.Factory).WaitForAsync(email, "confirm-email");

        await AssertErrorAsync(
            await client.PostAsJsonAsync(
                "/api/auth/change-password", new { currentPassword = Password, newPassword = "too short" }, Ct),
            HttpStatusCode.BadRequest,
            "invalid_password");
        await AssertErrorAsync(
            await PostResetPasswordAsync(client, userId, "bm90IGEgdG9rZW4", NewPassword), HttpStatusCode.BadRequest, "invalid_link");

        await AssertNoNoticeIsWaitingAsync(fixture.Factory, userId);
        Assert.Single(Emails(fixture.Factory).SentTo(email));
        Assert.Equal(HttpStatusCode.OK, (await PostLoginAsync(client, email, Password)).StatusCode);
    }

    [Fact]
    public async Task TheWholeEmail_IsOnlySentWhenAskedFor_AndOnlyToItsOwner()
    {
        var email = NewEmail();
        var otherEmail = NewEmail();
        using var client = fixture.Factory.CreateClient();
        using var other = fixture.Factory.CreateClient();
        await RegisterAsync(client, email);
        await RegisterAsync(other, otherEmail);

        var login = await PostLoginAsync(client, email, Password);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        foreach (var body in new[]
        {
            await login.Content.ReadAsStringAsync(Ct),
            await client.GetStringAsync("/api/auth/session", Ct),
        })
        {
            Assert.Contains("a****@example.com", body);
            Assert.DoesNotContain(email, body, StringComparison.OrdinalIgnoreCase);
        }

        Assert.Equal(email, await RevealEmailAsync(client));
        Assert.Equal(otherEmail, await RevealEmailAsync(other));
    }

    [Fact]
    public async Task SignedOut_NoEmailIsRevealed_AndNoConfirmationIsSent()
    {
        using var client = fixture.Factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync("/api/auth/reveal-email", null, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await PostResendOwnConfirmationAsync(client)).StatusCode);
    }

    [Fact]
    public async Task TheOwnConfirmation_IsSentAgainWithoutTheAddress_UntilItIsConfirmed()
    {
        var email = NewEmail();
        using var client = fixture.Factory.CreateClient();
        await RegisterAsync(client, email);

        Assert.Equal(HttpStatusCode.NoContent, (await PostResendOwnConfirmationAsync(client)).StatusCode);
        var sent = await Emails(fixture.Factory).WaitForAsync(email, "confirm-email", count: 2);

        var (userId, code) = LinkParameters(sent[^1]);
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await client.PostAsJsonAsync("/api/auth/confirm-email", new { userId, code }, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await PostResendOwnConfirmationAsync(client)).StatusCode);
        // Emails go out in order, so a third confirmation would have arrived before the reset link.
        Assert.Equal(HttpStatusCode.NoContent, (await PostForgotPasswordAsync(client, email)).StatusCode);
        await Emails(fixture.Factory).WaitForAsync(email, "reset-password");
        Assert.Equal(3, Emails(fixture.Factory).SentTo(email).Count);
    }

    [Fact]
    public async Task StoredEmails_AreEncrypted_AlsoWhileAChangeWaitsForItsLink()
    {
        var email = NewEmail();
        var newEmail = NewEmail();
        using var client = fixture.Factory.CreateClient();
        var userId = (await RegisterAsync(client, email)).UserId;
        Assert.Equal(HttpStatusCode.OK, (await PostChangeEmailAsync(client, newEmail, Password)).StatusCode);

        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        var crypto = scope.ServiceProvider.GetRequiredService<ICryptoService>();
        var row = await context.Users.AsNoTracking().SingleAsync(u => u.Id == userId, Ct);
        var pending = await context.UserTokens.AsNoTracking().SingleAsync(t => t.UserId == userId, Ct);

        Assert.Equal(email, crypto.Decrypt(row.Email!, row.DataKey));
        Assert.Equal(crypto.HashEmail(email.ToUpperInvariant()), row.NormalizedEmail);
        Assert.Equal(userId.ToString(), row.UserName);
        Assert.Equal(newEmail, crypto.Decrypt(pending.Value!, row.DataKey));

        using var other = fixture.Factory.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await PostLoginAsync(other, email.ToUpperInvariant(), Password)).StatusCode);
    }

    [Fact]
    public async Task ChangingTheEmail_WithoutEmailSending_HappensAtOnce()
    {
        await using var factory = fixture.Factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IEmailSender>();
            services.AddSingleton<IEmailSender>(new FakeEmailSender { IsEnabled = false });
        }));
        var newEmail = NewEmail();
        using var client = factory.CreateClient();
        await RegisterAsync(client, NewEmail());
        Assert.False((await ConfigAsync(factory)).EmailEnabled);

        var changed = await PostChangeEmailAsync(client, newEmail, Password);
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        Assert.False((await changed.Content.ReadFromJsonAsync<ChangeEmailResponse>(Ct))!.ConfirmationSent);

        var session = await SessionAsync(client);
        Assert.True(session.SignedIn);
        Assert.Equal(newEmail, await RevealEmailAsync(client));
        Assert.False(session.EmailConfirmed);
        using var other = factory.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await PostLoginAsync(other, newEmail, Password)).StatusCode);
    }

    [Fact]
    public async Task SigningOut_EndsTheSession()
    {
        using var client = fixture.Factory.CreateClient();
        var registered = await PostRegisterAsync(client, NewEmail());
        Assert.Equal(HttpStatusCode.Created, registered.StatusCode);
        var cookie = Assert.Single(registered.Headers.GetValues("Set-Cookie"), c => c.StartsWith("kunbord_session="));
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/workspace", Ct)).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync("/api/auth/logout", null, Ct)).StatusCode);

        Assert.False((await SessionAsync(client)).SignedIn);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/workspace", Ct)).StatusCode);
    }

    [Fact]
    public async Task DeletingTheAccount_EndsEverySessionOfIt()
    {
        await EnsureOwnerAsync();
        var email = NewEmail();
        using var thisDevice = fixture.Factory.CreateClient();
        Assert.Equal(InstanceRoles.Member, (await RegisterAsync(thisDevice, email)).Role);
        using var otherDevice = fixture.Factory.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await PostLoginAsync(otherDevice, email, Password)).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await thisDevice.DeleteAsync("/api/user/me", Ct)).StatusCode);

        Assert.False((await SessionAsync(thisDevice)).SignedIn);
        Assert.False((await SessionAsync(otherDevice)).SignedIn);
        Assert.Equal(HttpStatusCode.Unauthorized, (await otherDevice.GetAsync("/api/workspace", Ct)).StatusCode);
        await AssertErrorAsync(await PostLoginAsync(otherDevice, email, Password), HttpStatusCode.BadRequest, "invalid_credentials");
    }

    [Fact]
    public async Task TheOwner_CannotDeleteTheirAccount_WhileOtherAccountsExist()
    {
        await RemoveOwnerAsync();
        using var client = fixture.Factory.CreateClient();
        Assert.Equal(InstanceRoles.Owner, (await RegisterAsync(client, NewEmail())).Role);
        await RegisterSignedOutAsync();

        await AssertErrorAsync(await client.DeleteAsync("/api/user/me", Ct), HttpStatusCode.Conflict, "transfer_ownership_first");
        Assert.True((await SessionAsync(client)).SignedIn);
    }

    [Fact]
    public async Task SignedOut_TheSessionSaysSo_AndTheConfigDescribesSignUp()
    {
        using var client = fixture.Factory.CreateClient();

        Assert.Equal(SessionDto.SignedOut, await SessionAsync(client));
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/workspace", Ct)).StatusCode);

        var config = await ConfigAsync(fixture.Factory);
        Assert.Equal(RegistrationMode.Open, config.Registration);
        Assert.True(config.EmailEnabled);
        Assert.False(config.EmailConfirmationRequired);
        Assert.Equal(12, config.MinPasswordLength);
    }

    [Theory]
    [InlineData("1.2.3", "1.2.3")]
    [InlineData("", "dev")]
    public async Task TheConfig_SaysWhichReleaseThisIs(string setting, string expected)
    {
        await using var factory = fixture.Factory.WithWebHostBuilder(builder => builder.UseSetting("KUNBORD_VERSION", setting));

        Assert.Equal(expected, (await ConfigAsync(factory)).Version);
    }

    [Fact]
    public async Task SignInAndEmailRequests_AreLimitedPerAddress()
    {
        await using var factory = fixture.Factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.Configure<AuthOptions>(options =>
            {
                options.SignInRequestsPerMinute = 2;
                options.EmailRequestsPerHour = 1;
            })));
        var email = NewEmail();
        using var client = factory.CreateClient();

        await AssertErrorAsync(await PostLoginAsync(client, email, Password), HttpStatusCode.BadRequest, "invalid_credentials");
        await AssertErrorAsync(await PostLoginAsync(client, email, Password), HttpStatusCode.BadRequest, "invalid_credentials");
        await AssertErrorAsync(await PostLoginAsync(client, email, Password), HttpStatusCode.TooManyRequests, "rate_limited");
        await AssertErrorAsync(await PostRegisterAsync(client, NewEmail()), HttpStatusCode.TooManyRequests, "rate_limited");

        Assert.Equal(HttpStatusCode.NoContent, (await PostForgotPasswordAsync(client, email)).StatusCode);
        await AssertErrorAsync(
            await client.PostAsJsonAsync("/api/auth/resend-confirmation", new { email }, Ct),
            HttpStatusCode.TooManyRequests,
            "rate_limited");
    }

    [Fact]
    public async Task RevealingTheEmail_AndResendingTheOwnConfirmation_AreLimitedPerAddress()
    {
        await using var factory = fixture.Factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.Configure<AuthOptions>(options =>
            {
                options.SignInRequestsPerMinute = 2;
                options.EmailRequestsPerHour = 1;
            })));
        var email = NewEmail();
        using var client = factory.CreateClient();
        await RegisterAsync(client, email);

        Assert.Equal(email, await RevealEmailAsync(client));
        await AssertErrorAsync(
            await client.PostAsync("/api/auth/reveal-email", null, Ct), HttpStatusCode.TooManyRequests, "rate_limited");

        Assert.Equal(HttpStatusCode.NoContent, (await PostResendOwnConfirmationAsync(client)).StatusCode);
        await AssertErrorAsync(await PostResendOwnConfirmationAsync(client), HttpStatusCode.TooManyRequests, "rate_limited");
    }

    private WebApplicationFactory<Program> FactoryWith(RegistrationMode registration) =>
        fixture.Factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.Configure<AuthOptions>(options => options.Registration = registration)));

    /// <summary>A backend of its own on the same database, which doesn't wait between two attempts at an email.</summary>
    private WebApplicationFactory<Program> FactoryWith(FakeEmailSender sender) =>
        fixture.Factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IEmailSender>();
            services.AddSingleton<IEmailSender>(sender);
            services.Remove(services.Single(service => service.ImplementationType == typeof(EmailDelivery)));
            services.AddSingleton<IHostedService>(provider => new EmailDelivery(
                provider.GetRequiredService<EmailOutbox>(),
                sender,
                provider.GetRequiredService<ILogger<EmailDelivery>>())
            {
                RetryDelays = [TimeSpan.Zero, TimeSpan.Zero],
            });
        }));

    private static string NewEmail() => $"auth_{Guid.NewGuid():N}@example.com";

    /// <summary>37 characters, under <see cref="User.MaxDisplayNameLength"/>.</summary>
    private static string NewUsername() => $"auth_{Guid.NewGuid():N}";

    /// <summary>With a fresh username unless <paramref name="username"/> is given.</summary>
    private static Task<HttpResponseMessage> PostRegisterAsync(
        HttpClient client,
        string email,
        Guid? inviteId = null,
        string? inviteHash = null,
        string password = Password,
        string? username = null) =>
        client.PostAsJsonAsync(
            "/api/auth/register",
            new { email, password, username = username ?? NewUsername(), inviteId, inviteHash },
            Ct);

    private static async Task<RegisterResponse> RegisterAsync(HttpClient client, string email, string? username = null)
    {
        var response = await PostRegisterAsync(client, email, username: username);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<RegisterResponse>(Ct))!;
    }

    /// <summary>Signs up a Member (or the Owner) from a client that is thrown away; returns its email.</summary>
    private async Task<string> RegisterSignedOutAsync()
    {
        var email = NewEmail();
        using var client = fixture.Factory.CreateClient();
        await RegisterAsync(client, email);
        return email;
    }

    private static Task<HttpResponseMessage> PostLoginAsync(HttpClient client, string email, string password) =>
        client.PostAsJsonAsync("/api/auth/login", new { email, password }, Ct);

    private static Task<HttpResponseMessage> PostForgotPasswordAsync(HttpClient client, string email, string language = "en") =>
        client.PostAsJsonAsync("/api/auth/forgot-password", new { email, language }, Ct);

    private static Task<HttpResponseMessage> PostResetPasswordAsync(HttpClient client, Guid userId, string code, string newPassword) =>
        client.PostAsJsonAsync("/api/auth/reset-password", new { userId, code, newPassword }, Ct);

    private static Task<HttpResponseMessage> PostChangePasswordAsync(HttpClient client, string currentPassword) =>
        client.PostAsJsonAsync("/api/auth/change-password", new { currentPassword, newPassword = NewPassword }, Ct);

    private static Task<HttpResponseMessage> PostChangeEmailAsync(HttpClient client, string newEmail, string password) =>
        client.PostAsJsonAsync("/api/auth/change-email", new { newEmail, password }, Ct);

    private static Task<HttpResponseMessage> PostResendOwnConfirmationAsync(HttpClient client) =>
        client.PostAsJsonAsync("/api/auth/resend-own-confirmation", new { language = "en" }, Ct);

    private static async Task<string> RevealEmailAsync(HttpClient client)
    {
        var response = await client.PostAsync("/api/auth/reveal-email", null, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<RevealedEmailDto>(Ct))!.Email;
    }

    private static async Task<SessionDto> SessionAsync(HttpClient client)
    {
        var response = await client.GetAsync("/api/auth/session", Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<SessionDto>(Ct))!;
    }

    private static async Task<AuthConfigDto> ConfigAsync(WebApplicationFactory<Program> factory)
    {
        using var client = factory.CreateClient();
        return (await client.GetFromJsonAsync<AuthConfigDto>("/api/auth/config", Ct))!;
    }

    private static async Task<JsonElement> AssertErrorAsync(HttpResponseMessage response, HttpStatusCode status, string code)
    {
        Assert.Equal(status, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
        Assert.Equal(code, body.GetProperty("code").GetString());
        return body;
    }

    /// <summary>Returns once every notice to the account is sent, so one that was written shows up in what was sent.</summary>
    private static async Task AssertNoNoticeIsWaitingAsync(WebApplicationFactory<Program> factory, Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        for (var i = 0; i < 100 && await context.PendingEmails.AnyAsync(e => e.UserId == userId, Ct); i++)
            await Task.Delay(50, Ct);
        Assert.False(await context.PendingEmails.AnyAsync(e => e.UserId == userId, Ct));
    }

    private static FakeEmailSender Emails(WebApplicationFactory<Program> factory) =>
        (FakeEmailSender)factory.Services.GetRequiredService<IEmailSender>();

    private static (Guid UserId, string Code) LinkParameters(EmailMessage email)
    {
        // Not an absolute address: the tests set no PUBLIC_URL.
        var link = email.Link!;
        var query = QueryHelpers.ParseQuery(link[link.IndexOf('?')..]);
        return (Guid.Parse(query["userId"].ToString()), query["code"].ToString());
    }

    /// <summary>A shared workspace of the fixture's test user, and an invite link to it.</summary>
    private async Task<WorkspaceInviteCreatedDto> CreateInviteAsync()
    {
        var created = await fixture.Client.PostAsJsonAsync(
            "/api/workspace",
            new CreateWorkspaceRequest { Name = "Sign-up invite", Publicity = WorkspacePublicity.Shared },
            Ct);
        created.EnsureSuccessStatusCode();
        var workspace = (await created.Content.ReadFromJsonAsync<WorkspaceDto>(Ct))!;

        var invite = await fixture.Client.PostAsync($"/api/workspaceinvite?workspaceId={workspace.Id}", null, Ct);
        invite.EnsureSuccessStatusCode();
        return (await invite.Content.ReadFromJsonAsync<WorkspaceInviteCreatedDto>(Ct))!;
    }

    private async Task<int> CountOwnersAsync()
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        return await context.UserRoles.CountAsync(r => r.RoleId == InstanceRoles.OwnerId, Ct);
    }

    /// <summary>Takes the Owner role from whoever holds it, so the next sign-up becomes the Owner.</summary>
    private async Task RemoveOwnerAsync()
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<DataContext>();
        await context.UserRoles.Where(r => r.RoleId == InstanceRoles.OwnerId).ExecuteDeleteAsync(Ct);
    }

    /// <summary>Makes sure the next sign-up becomes a Member.</summary>
    private async Task EnsureOwnerAsync()
    {
        if (await CountOwnersAsync() == 0)
            await RegisterSignedOutAsync();
    }
}
