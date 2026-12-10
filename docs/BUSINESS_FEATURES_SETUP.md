# UniVibe Organizer Marketplace — Setup and Feature Guide

## What's added
- Organizer account registration and role-based login.
- Organizer workspace with event creation, selectable promotion packages, event status, order status, event-view totals, registration totals, and attendee list.
- Admin business-management area: organizer verification, organizer-event approval/rejection, manual payment verification, editable promotion packages, user suspension/reactivation, platform counts and revenue totals.
- Event views are recorded when event details load. This is a raw view counter (not unique visitors).
- Student registrations now create an in-app notification record, attempt an email confirmation, and attach an `.ics` calendar invite.
- Optional student phone number and WhatsApp opt-in. WhatsApp Cloud API confirmation sends only if opted-in, API credentials are configured, and the approved template is available.
- `backend/cron/cron-reminders.php` sends 24-hour reminders and logs attempted email/WhatsApp reminders to prevent duplicate sends.
- Student event suggestions remain a separate flow from paid organizer event creation.

## Fresh install
1. Start Apache and MySQL in XAMPP.
2. Open phpMyAdmin and import `database/database.sql`.
3. Open `http://localhost/UniVibe_v2/`.
4. First API use creates the default admin if there isn't one: `admin@univibe.edu` / `Admin@12345`. Change it after first login.

## Existing UniVibe database
The API runs idempotent business-model table/column migrations when it loads. Back up the database before deploying. Do not re-import the full `database/database.sql` into an existing live database unless you intend to reset its seeded event records (the seed section clears and recreates events/registrations).

## Suggested organizer pricing (editable by admin)
- Starter: PKR 0 — standard listing and registration tracking.
- Campus Boost: PKR 3,000 — featured placement, homepage highlight, email campaign and analytics.
- Premium Campaign: PKR 8,000 — priority placement, banner, email campaign, optional WhatsApp and analytics report.

Packages are editable under Admin Dashboard → Business management → Pricing packages.

## Payment workflow status
Payment checkout is **not connected to a payment gateway**. Organizers select a package and submit their payment reference (manual bank transfer/other off-platform payment). Admin verifies the payment and marks the order paid. Event approval is blocked until a paid package order is verified (Starter is automatically marked paid). Add a real provider such as a locally available payment gateway only after its merchant account, keys, callbacks and testing credentials are supplied.

## Email + calendar
The registration confirmation uses PHP `mail()` with an `.ics` calendar attachment. Configure PHP's mail/sendmail or your hosting mail service, and set `UNIVIBE_MAIL_FROM` to a sender address. On a local XAMPP install, mail will commonly fail until SMTP/sendmail is configured. Registration itself still succeeds and the API response/log reports delivery status.

## WhatsApp Cloud API
1. Create/configure a Meta WhatsApp Business Platform app and phone number.
2. Create and approve templates whose names match the admin settings. Confirmation template `univibe_event_confirmation` and reminder template `univibe_event_reminder_24h` are defaults; each template needs four body parameters: student name, event title, event date, start time.
3. Admin Dashboard → Business management → WhatsApp API settings: enter Phone Number ID, access token and approved template names. Tokens are stored in the `platform_settings` table and never returned in API responses. Use a dedicated production token and restrict database access.
4. Student registration/profile allows phone and opt-in; messages are not sent without opt-in.
5. Ensure PHP cURL is enabled. API sends template messages through Meta Graph API.

## 24-hour reminders
Run `backend/cron/cron-reminders.php` hourly using Windows Task Scheduler (or server cron). For Windows XAMPP, create an hourly task with program `C:\\xampp\\php\\php.exe` and argument `C:\\xampp\\htdocs\\UniVibe_v2\\cron-reminders.php`. The script checks a roughly 24-hour window and logs each channel/event/user reminder so repeated runs do not send duplicates. Confirm PHP PDO MySQL, cURL, and mail are configured.

## Validation
PHP/JavaScript syntax checks were run. The workspace used for this build does not have a PDO MySQL driver or cURL extension, so live database, mail, WhatsApp, and browser integration testing could not be performed here. Please test on your XAMPP environment after database import and configuration.
