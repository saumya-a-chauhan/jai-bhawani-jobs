# Jai Bhawani website: how it is built

## The whole system

```
 Visitor's phone                         Rohan's phone
 index.html (5 languages)                admin.html (sign in)
      |                                       |
      | read open jobs                        | add, edit, fill, hide, delete jobs
      |                                       | read and answer enquiries
      v                                       v
 +-------------------- Supabase (one free project) --------------------+
 |  Database (Postgres):  jobs, enquiries, admins + access rules       |
 |  Sign-in:              email and password, admins only              |
 |  Server function:      "enquiry" <--- website forms arrive here     |
 +-------------------------------|-------------------------------------+
                                 v
                    Resend --> email alert to the office

 WhatsApp, Call: ordinary links from the page, no server needed
```

## Frontend

Plain HTML, CSS and JavaScript. No framework and no build step, so it loads fast on
cheap phones, hosts for free, and any developer can edit it.

| File | Job |
|---|---|
| `index.html`, `assets/app.js` | Public site |
| `admin.html`, `assets/admin.js` | Admin panel |
| `assets/config.js` | Phone, WhatsApp, email, database address. Edit details here |
| `assets/text.js` | Every sentence in English, Hindi, Punjabi, Bengali and Nepali |
| `assets/match.js` | Search: other words, spelling mistakes, similar jobs |
| `assets/store.js` | The only file that reads or writes data (demo or live) |
| `assets/roles.js` | The 150 posts, and the 9 services from the original site |
| `assets/style.css` | Colours and layout |

The phone number, email and offices also appear in `index.html`, so change them there too.

## Backend

| Table | What is in it | Who can read it | Who can change it |
|---|---|---|---|
| `jobs` | title, organisation, place, on site / remote / part remote, pay, timing, people needed, people filled, urgent, hidden | everyone (hidden ones: admin only) | admin |
| `enquiries` | quotation requests and call-back requests: name, number, email, role, count, place, status | admin only | admin. New ones come only through the server function |
| `admins` | who may manage the site | nobody through the website | you, in the Supabase dashboard |

The rules are enforced by the database itself, not by the page, so they cannot be
bypassed from a browser. A job can never have more people filled than needed.

## What happens when someone fills in a form

1. The server function checks the fields and blocks bots, more than 5 forms a day from
   one number, and more than 40 forms an hour in total.
2. It saves the enquiry. It shows in the admin panel as **New** within a minute.
3. It emails the office. If the email fails, the enquiry is still saved.
4. Rohan taps WhatsApp, Call or Email in the admin panel. The message is already written.
5. "Post as a job" turns a staff request into a job post.

## WhatsApp

**Now:** links that open a chat with the message written. Free, but the person presses send.
**Later, if needed:** WhatsApp Business Platform for automatic messages. It charges per
message and needs business verification with Meta.

## Going live

1. Create a free project at supabase.com, using the business email.
2. SQL Editor: run `supabase/migrations/0001_init.sql`.
3. Authentication: turn off new sign-ups, add Rohan as a user, then run
   `insert into public.admins select id from auth.users where email = 'ROHAN_EMAIL';`
4. Create a free Resend account with the same office email, and make an API key.
5. Deploy the function: `npx supabase functions deploy enquiry --project-ref PROJECT_ID`
   and set its secrets `SITE_ORIGIN`, `RESEND_API_KEY`, `ALERT_TO`.
6. In `assets/config.js`, set `BACKEND` to the project address and publishable key.
7. Cloudflare Pages builds the site from the `main` branch on GitHub after every push.
   Build command: `mkdir -p dist && cp -r *.html assets dist && (cp robots.txt sitemap.xml dist || true)`, output folder `dist`.
8. Password reset emails: in Authentication, set the Site URL to the admin page
   (`https://www.jaibhawanienterprises.in/admin`) and turn on custom SMTP with Resend
   (host `smtp.resend.com`, port 465, user `resend`, password = a Resend API key).
   Supabase's own mailer only writes to members of the Supabase team.
9. When the address changes, update it in `index.html`, `admin.html`, `robots.txt`, `sitemap.xml`
   the function's `SITE_ORIGIN` secret and the Site URL.

Live address: https://www.jaibhawanienterprises.in. The old `pages.dev` and GitHub Pages addresses forward to it.
The domain is registered and managed at GoDaddy, on GoDaddy's nameservers: `www` is a CNAME to
`jaibhawanijobs.pages.dev`, and GoDaddy forwards the address without `www` to `www`.
The form handler was deployed from the Supabase dashboard as one file: `handler.js` plus the last line of `index.ts`.

A free Supabase project pauses after about a week with almost no use. Regular visitors
prevent that. The paid plan removes the limit.

## Tests

`cd tests`, `npm install`, `npm test`. They run the real database rules and server function on a
local database. `node live-preview.mjs` opens the whole site in live mode with test data.
