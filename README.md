# 🎓 UniVibe — University Event Management Platform

A responsive, multi-page PHP + MySQL starter project. Every screen has its own HTML, CSS, and JavaScript file. `backend/api.php` is the single PHP backend entry point and contains the database connection, session handling, and API actions.

## ✨ Features

- Welcome page with 3-slide hero carousel
- Browse/search/filter events and view event details
- Student registration and login
- Register for an event; seats-left count updates
- Student dashboard with registrations and notifications
- Admin dashboard: create/edit/delete events, registrations, attendance, announcements
- Export registrations as CSV
- Contact form
- Responsive desktop/mobile layout

## 📋 Requirements

- XAMPP / WAMP / MAMP (PHP 8.0+ and MySQL/MariaDB)
- A modern browser

## 🛠️ Setup (XAMPP)

1. Extract the `UniVibe` folder into `C:\xampp\htdocs\`.
2. Start **Apache** and **MySQL** from the XAMPP Control Panel.
3. Open `http://localhost/phpmyadmin`.
4. Create a database named `univibe`.
5. Select the database and import `database/database.sql`.
6. Open `backend/api.php` and confirm the database settings near the top:
   - host: `localhost`
   - database: `univibe`
   - username: `root`
   - password: empty (default XAMPP)
7. Visit `http://localhost/UniVibe/index.html`.

## 🔑 First admin account

The API automatically creates the default admin account if no admin exists:

- Email: `admin@univibe.edu`
- Password: `Admin@12345`

**Change this password immediately after your first login.** This is a development starter, not a production deployment. For production, use HTTPS, SMTP for email notifications, CSRF protection, rate limiting, secure hosting, and environment-based secrets.

## 📁 Project structure

```text
UniVibe/
├── index.html                     # Landing page (web entry point)
├── pages/                         # All other screens
│   ├── about.html · contact.html
│   ├── events.html · event-details.html (reads ?id=)
│   ├── login.html · register.html · forgot-password.html · reset-password.html
│   ├── profile.html
│   ├── student-dashboard.html
│   ├── organizer-register.html · organizer-dashboard.html
│   └── admin-dashboard.html
├── assets/
│   ├── css/                       # shared.css + one stylesheet per screen group
│   ├── js/                        # shared.js (API/ROOT/PAGES helpers) + one script per screen
│   ├── images/                    # Event, slideshow and header images
│   ├── uploads/event-posters/     # Organizer uploads (PHP execution blocked via .htaccess)
│   └── logo.svg
├── backend/
│   ├── api.php                    # Single PHP backend: DB connection, sessions, API actions
│   ├── smtp-mail.php              # Standalone SMTP mail helper
│   ├── cron/cron-reminders.php    # Hourly 24-hour reminder job
│   └── tools/envtest.php          # Dev-only: checks SMTP env vars (do not deploy)
├── database/database.sql          # Schema + seed data
├── docs/BUSINESS_FEATURES_SETUP.md
├── .gitignore
└── README.md
```

> Image paths stored in the database (e.g. `assets/images/event-01.jpg`) are relative to the project root. `assets/js/shared.js` resolves them, so pages in `pages/` display them correctly.

## ⚠️ Important notes

- The event photos use Unsplash image URLs, so an internet connection is required to load them. Replace them with your own licensed images in the `assets/images/` folder if you want a fully offline project.
- The contact form currently stores no message because an email service is not configured. It validates and shows a success state; connect SMTP or add a `messages` table to persist messages.
- Browser pages are separate `.html` files; the PHP API is called using `fetch()` from each page.

## 🚀 Updated features (v2)

- Expanded sample event collection (20 additional campus events across technology, cultural, workshop, competition, sports and seminar categories).
- Students can suggest events from their dashboard; administrators approve or reject suggestions before publication.
- Password visibility toggle on sign-in and sign-up forms.
- Responsive dashboard drawer with Overview, Explore Events, My registrations, My profile and Logout.
- Editable My Profile page.
- Local campus-festival image asset used as a reliable fallback for event cards and the login/sign-up artwork.
- Admin dashboard includes quick Add Event navigation and pending student suggestions.

After replacing the old project, import the updated `database/database.sql` in phpMyAdmin to create the new `event_suggestions` table and add the extra sample events. Existing tables and existing events are preserved; seed events are inserted only if their titles are not already present.

## 🖼️ Latest visual and event updates

- Login and sign-up now use separate campus images from the UniVibe artwork.
- The starter database seeds exactly 12 events, each with its own local SVG illustration (no repeated event image).
- Students can submit event suggestions from the dashboard; administrators can review and approve them.
- Student and admin dashboards include a refreshed purple welcome header, interactive stat cards, and responsive drawer navigation.

If you are importing this updated `database/database.sql` into an existing database, export a backup first. The demo seed section clears registrations and events so it can recreate the exact 12 starter events.

## 🎨 Visual refresh

The interface uses a professional navy, teal and off-white palette. The home-page slideshow uses three different locally stored generated photographic images. The 12 seeded events each use a distinct locally stored generated photographic image. Login and sign-up pages use a compact desktop viewport layout; on small mobile screens they remain naturally scrollable for accessibility.

## 🧭 Latest visual and navigation fixes

- Replaced remaining purple accents with a consistent navy, teal and off-white theme.
- Added locally bundled imagery to the About page.
- Updated the landing-page carousel to cycle through three different local images.
- Added an Add an event action to Explore Events (sign-in required to submit).
- Added an always-visible hamburger control and off-canvas drawer on both dashboards.

## 🌟 November 2026 visual and dashboard refresh

- Replaced landing, About, Contact, login and signup artwork with high-resolution locally stored images.
- Student and admin workspaces now use a dedicated dashboard toolbar and a working left-side navigation drawer.
- The drawer opens from the Menu button and closes with its close button, the dimmed backdrop, Escape, or a navigation link.
- Public-site navigation and footer are intentionally hidden inside authenticated dashboards.
- Palette: navy, teal and warm off-white.

## 📱 Latest visual and navigation update

- Replaced the third landing-page slideshow image with a separate campus festival photograph.
- Added independent local header images for the About and Contact pages.
- Added a photographic student dashboard welcome banner.
- Reorganized the student drawer into My Campus, Community, and Account groups.
- Reorganized the admin drawer into Management, Student Activity, and Account groups.
- Added a shared accessible drawer controller for both dashboards, including hamburger toggle, close button, outside click, Escape key, and active-page highlighting.

## 🏪 Organizer Marketplace / Business Features

The project now includes separate organizer accounts and a dedicated organizer dashboard, configurable promotion packages, event approval, manual payment-reference submission and verification, organizer verification, event-view and registration analytics, audience/attendee list, admin business controls, optional WhatsApp confirmations, email confirmations with calendar attachment, and a reminder script. See `BUSINESS_FEATURES_SETUP.md` for deployment and integration instructions.

**External integrations require setup:** student signup welcome emails use Resend (see below); event registration confirmations and reminders still use PHP mail/SMTP; WhatsApp messages require Meta Cloud API credentials and approved templates; scheduled reminders require Task Scheduler/cron. Online payment checkout is not connected yet—the current payment process is manual reference submission and admin verification.

## 🔐 Google sign-in and password recovery

- Google sign-in uses a Google OAuth **Web application** client ID configured in `backend/api.php` (the public client ID may optionally be overridden with `UNIVIBE_GOOGLE_CLIENT_ID`). Add the site's origin (for local XAMPP, `http://localhost`) to its authorized JavaScript origins. Keep the consent screen in Testing and add each tester under Audience until the app is ready to publish.
- Google sign-in uses Google's Identity Services button and verifies the ID-token signature against Google's public keys, including audience, expiry, email verification, and a session nonce. PHP OpenSSL and HTTPS stream access (`allow_url_fopen`) must be enabled; cURL is not required. Google sign-up creates student accounts; Google login only logs into an existing account.
- Password recovery requires PHP mail/SMTP to be configured and `UNIVIBE_APP_URL` set to the browser-accessible app base URL, for example `http://localhost/UniVibe_v2` locally or the HTTPS production URL. Set `UNIVIBE_MAIL_FROM` to a sender address accepted by that mail service.
- Reset links are single-use, expire after 60 minutes, and are stored only as token hashes. The request screen uses a generic response whether or not an account exists.

## 💌 Signup welcome email

- Student signup (email/password or first-time Google signup) and organizer signup send role-specific welcome emails through the Resend API after the account is saved. Existing Google logins do not resend welcome messages. Email failure does not block account creation; email/password signup pages report whether the message was sent.
- Set `UNIVIBE_RESEND_API_KEY` in the Apache/PHP environment, then restart Apache. Do not put the API key in JavaScript or commit it to the repository.
- The sender defaults to `UniVibe <onboarding@resend.dev>` for development. Resend's test sender is limited to your verified account email; verify your own domain in Resend and set `UNIVIBE_MAIL_FROM` to a sender on that domain before emailing students.
- PHP HTTPS stream access (`allow_url_fopen`) must be enabled. The welcome email uses Resend's HTTPS API and does not depend on XAMPP's local SMTP server.

## 📬 Contact form emails

Messages sent from `pages/contact.html` are emailed to **hafsasaghir06@gmail.com** (change it with the `UNIVIBE_CONTACT_TO` environment variable). The visitor's address is set as _Reply-To_, so pressing Reply answers them directly. Every message is also saved in the `contact_messages` table (created automatically), so nothing is lost if email delivery fails.

Email delivery uses the same Gmail SMTP settings as the welcome emails. Set these environment variables (use a Gmail **App Password**, not your normal password):

- `UNIVIBE_SMTP_USER` — the Gmail address that sends the mail
- `UNIVIBE_SMTP_PASS` — the 16-character App Password

Without them, messages are still saved in the database but no email is sent. Check Apache's `error.log` if emails do not arrive.

## 🎟️ Event registration confirmation emails

The event-registration API now sends a styled confirmation email after the database registration succeeds. It includes the event title, category, date, time (Pakistan time), and venue. The result is recorded in `notification_log`; the registration itself remains saved even if the email provider is unavailable.

### ⚙️ Configure Gmail SMTP (recommended for local XAMPP testing)

1. Use a Gmail account for the UniVibe sender and enable 2-Step Verification.
2. Create a Google **App Password** for Mail (use the 16-character app password, not your normal Gmail password).
3. Set these environment variables for Apache/PHP before starting Apache:
   - `UNIVIBE_SMTP_USER` = your sender Gmail address
   - `UNIVIBE_SMTP_PASS` = the 16-character Google App Password (spaces are okay)
   - `UNIVIBE_SMTP_HOST` = `smtp.gmail.com`
   - `UNIVIBE_SMTP_PORT` = `465`
4. Restart Apache and register for a test event using a student account with a real email address. Check Inbox and Spam.

Do not put the app password in JavaScript, HTML, or a public GitHub repository. On Windows/XAMPP, set the variables in the environment used by Apache (for example, Windows System Properties → Environment Variables), then restart Apache. If your environment does not pass variables to Apache, configure them in a private server-side config file outside the public web root and read them from PHP. Never commit that file.

Without SMTP credentials, local XAMPP generally cannot deliver email by itself. The website will still save the event registration and display that email delivery is not configured.

## 🆕 What's new in this version

- 3D hero (Three.js cap + orbiting tickets), scroll reveals, count-up stats, card tilt, parallax, animated gradients
- Dark mode toggle (bottom-right button, remembered per browser)
- Events page: quick filters (week/month/saved), grid + calendar view, countdown chips, save-for-later hearts
- Event details: countdown, Add to Google Calendar / .ics, Share, map, QR ticket after registering, reviews and ratings
- Student dashboard: Ticket button on each registration, Saved events list, charts
- Admin & organizer dashboards: Chart.js charts
- Organizers can edit / delete / cancel their own events (server-checked ownership)
- Toast messages replace alert() boxes, skeleton loaders, favicon, social preview tags, custom 404 page
- Libraries are bundled locally in assets/vendor (three.js, Chart.js, qrcode) - no CDN needed

## 🔒 Google sign-in note

`backend/cacert.pem` is the Mozilla CA bundle. api.php uses it to download Google's public keys over HTTPS, so Google sign-in works on XAMPP without editing php.ini.
Built by <Hafsa Saghir
         Sap Id:62421>
