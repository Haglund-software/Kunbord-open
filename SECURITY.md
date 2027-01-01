# Security

## Reporting a vulnerability

Report it privately through GitHub: on the
[Security tab](https://github.com/Haglund-software/Kunbord-open/security) of this repository, choose **Report a
vulnerability**. Don't open a public issue, pull request or discussion about it.

Include what you found, how to reproduce it, and what an attacker could do with it. A proof of concept against your own
installation helps. Never test against an installation that isn't yours.

Kunbord is maintained by one person, so replies can take a few days. You'll hear back once the report has been read,
and again when there is a fix. Once a fix is released, the advisory is published with credit to you, unless you'd
rather stay anonymous.

## Supported versions

Fixes go into `main` and the next release. Older releases don't get fixes, so update to get them
(`Docs/docker-compose.md`, "Update").

## In scope

The code in this repository: the backend, the frontend, and the default `docker-compose.yml` and
`caddy/Caddyfile`.

Not in scope:

- A problem that needs settings the docs warn against, such as `ASPNETCORE_ENVIRONMENT=Development` on a reachable
  server, or a `TRUSTED_PROXIES` range that untrusted clients can connect from.
- Vulnerabilities in a dependency that Kunbord doesn't make worse. Report those to the dependency. If Kunbord uses an
  affected version, an issue asking to update it is welcome.
- Missing hardening without a way to exploit it, and denial of service by sheer traffic volume.

## What Kunbord protects, and what it doesn't

- **Encryption at rest.** Workspace content (names, descriptions, activity log entries, notification text), usernames
  and email addresses are encrypted with AES-256-GCM before they reach the database, with a separate key for each
  workspace and user. Those keys are encrypted with `ENCRYPTION_MASTER_KEY_1`. Next to each username and email address is
  a hash keyed with `ENCRYPTION_BLIND_INDEX_KEY`, which keeps them unique and lets sign-in find the account. A database
  dump or backup on its own doesn't reveal any of it. Ids, dates, roles, priorities and settings are not encrypted.
- **Older copies.** Version 0.0.3 and earlier stored email addresses unencrypted, so backups from then still hold them.
- **Not end-to-end.** The server holds the master key, so whoever runs the installation, or anyone who gets into the
  server, can read everything.
- **Sign-in.** Passwords are hashed by ASP.NET Core Identity and must be at least 12 characters. Five wrong passwords
  lock an account for five minutes, and sign-in attempts are rate limited per IP address. The session cookie is
  HttpOnly and `SameSite=Strict`, and every write needs a header that another site can't send. With email set up, people
  are told when their password changes. Their address is told when someone asks to change it, while a new password still
  stops that, and again when it has changed.
- **Email addresses on screen.** The app shows people their own address masked until they press "Show full email", and
  never shows anyone else's. This protects against someone seeing the screen, not against someone who has taken over
  the session: they can ask for the address the same way.
- **Emails.** An email is not encrypted by Kunbord: your mail provider and anyone with access to the inbox can read it.
  Notification emails, which people turn on themselves, therefore hold only workspace names and the number of unread
  notifications, not what they are about or who caused them. A workspace name with a web address in it is left out, so
  that nobody can send you a link that way.
- **The proxy.** Caddy sends a strict Content-Security-Policy and rate limits each IP address. It only believes a
  forwarded client address from a proxy listed in `TRUSTED_PROXIES`.

How the encryption works, and how to rotate the master key, is in `Docs/backend.md`.

## Running Kunbord safely

- Keep `ASPNETCORE_ENVIRONMENT=Production`, the default. `Development` writes password reset links and database values
  to the log.
- Use HTTPS whenever Kunbord is reachable from outside your network, and set `PUBLIC_URL` to the `https://` address.
- Keep the two encryption keys out of backups of the database. A backup together with its keys is readable; without
  the master key, it can't be restored either. Store the keys somewhere separate and safe.
- Behind another proxy or tunnel, set `TRUSTED_PROXIES` and make sure visitors can only reach Kunbord through it
  (`Docs/docker-compose.md`, "Behind another proxy").
- Set up email (SMTP or Resend). Without it, nobody can reset a forgotten password and email addresses are never confirmed.
- Update regularly, and back up the database before each update.
