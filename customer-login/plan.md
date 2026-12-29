# Customer login: the plan

**Nothing here is connected yet.** The app still keeps everything in the browser. This folder holds what is ready: this plan, the database (`setup.sql`) and a first privacy text (`privacy-text.md`).

## What customers get

- They sign in with their email address and see only their own fields, on every phone and computer.
- The owner of a field can let a worker in. A worker sees the field and can use the pump, the valves, washing, the lights, the siren and the emergency stop, but cannot turn the solar on or change settings.
- Every press is written down with the time and the person, and nobody can change that list later.

The server checks all of this itself. The PIN in the app is only a light lock.

## What we suggest

[Supabase](https://supabase.com): a database, a login and the rules for who sees what, in one service. We read these facts on their pages on 29 December 2026. Check them again before you sign up.

| | Free | Pro |
| --- | --- | --- |
| Price | $0 | from $25 a month |
| People who sign in each month | 50,000 | 100,000 |
| Database | 500 MB | 8 GB |
| Backups | None | Every day, kept for 7 days |
| When nobody uses it | Paused after a week | Keeps running |

Source: [Supabase pricing](https://supabase.com/pricing). **Free is good for trying. Use Pro before the first paying customer**, because Free has no backups and can pause.

Two more things to know:

- **Emails:** the built-in email is only for tests: [2 messages an hour, and only to your own team](https://supabase.com/docs/guides/auth/auth-smtp). For customers you also need an email service of your own. We have not compared prices of those yet.
- **Place of the server:** choose Mumbai or Singapore, the nearest ones to Bangladesh on [their list](https://supabase.com/docs/guides/platform/regions). It cannot be changed later. Ask a lawyer whether customer data may be kept outside Bangladesh.

## Your part

1. Open an account at supabase.com yourself. Use a strong password and turn on two-step login.
2. Make a project named `agrivoltaic-test`. Keep the database password in your password manager.
3. Open "SQL Editor", paste all of `setup.sql` and press Run.
4. Do the four checks at the end of `setup.sql`.
5. Find the **project URL** and the **publishable key**. These two are made to be public and go into the app.

**Never share the secret key (older name: `service_role`) or the database password**, not in a chat, not in a file of this project. The secret key can read every customer's data.

## Then the app needs

1. A sign-in page, in English and Bangla.
2. Saving fields to the server as well as in the browser, so that the app still works without internet. If two devices change the same field, the newer one wins and the other is offered as a copy.
3. A question at the first sign-in: "Move the fields of this browser to your account?"
4. A way to invite a worker by email.
5. "Download my data" and "Delete my account".
6. A test with two customers and one worker, where each tries to open what is not theirs.

Not in the first version: photos of the pest diary, your own customer list and prices. They stay in the browser.

## Before real customers

- Let a lawyer read the privacy text.
- Let someone who knows Supabase look at the rules in `setup.sql`. **They were written carefully but have not been run on a real database yet.**
- Put the real machines behind the server only after the login has worked for some weeks.
