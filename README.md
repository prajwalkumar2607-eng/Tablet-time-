# Tablet Time

Tablet Time is a family care coordination app. A family organizer can create patient profiles and invite each patient or relative to sign in with their own verified account. Joined members can open all family profiles and the health information the organizer has enabled. The app records user-entered reports; it does not verify that a medicine was taken and is not an emergency monitoring service.

## Run locally

1. Install Node.js 20.19 or later.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Set `NEON_AUTH_COOKIE_SECRET` to a random value of at least 32 characters and set `DATABASE_URL` to the pooled connection string for your Neon database. The example values are placeholders; they do not provide a working database or account.
5. Configure the Neon Object Storage values in `.env.local` for private medical file uploads and set `NEXT_PUBLIC_APP_URL` to the app origin.
6. Apply the SQL migrations in `database/` in numeric order (001–019). For an existing database, apply the migrations missing from its current schema before deploying code that uses them.
7. Run `npm run dev` and open `http://localhost:3000`.

Use a development database and test data until deployment security, backups, file scanning, email delivery, and privacy review are complete.

## Included flows

- Email/password sign-up and sign-in, email verification, and one-time-code password recovery.
- One organizer account can create up to 12 patient profiles. Patients and relatives can join with separate verified accounts, then switch between all profiles in that family space.
- Dose reports require an explicit patient/helper choice. A helper may enter a self-reported name; this is not independently verified. Authorized users can correct a report, and its change and stock adjustment are retained in the care history.
- Medicines, prescribed instructions, daily schedules, dose events and reports, and stock tracking. A taken report deducts stock once; a not-taken report does not.
- Stock may be recorded in units, mL, or drops, with quantities to three decimal places. The prescribed dose is still entered as provided by the care team.
- Single-use family invitations matched to a verified email. Accepted members can see every family profile and, by default, the medicine schedule, dose reports, stock, appointments, and records. The organizer can change these sharing choices for the whole family or revoke a member from the whole family.
- Appointments stored and displayed using the patient’s time zone.
- Private medical record uploads, short-lived download links, and access logs. Supported files are PDF, JPG, PNG, and WebP up to 10 MB. Type signatures are checked, but malware scanning is not enabled. English image OCR runs in the browser and must be reviewed before the file is uploaded.
- Voice-assisted dose reporting where supported by the browser. The transcript and proposed choice require confirmation before saving; the browser provider may process speech according to its own terms.
- English, Hindi, and 15 additional Indian-language options. The choice is stored in a first-party cookie; translations are currently partial, and the language selector tells users that some screens remain in English. Email verification, password recovery, legal pages, and other screens also remain English. Have fluent speakers review all health-related translations before broad use. Voice intent matching and spoken guidance currently work most reliably in English and Hindi.
- Browser-open reminders; closed-browser push stays unavailable until keys, a sender contact, and a scheduler are configured. Lock-screen reminders use generic text and open the family profile chooser, so the person can select the correct care plan on a shared phone. The reminder screen states that notifications can be delayed or unavailable.
- Dismissing, snoozing, or opening a reminder never records a medicine as taken. Dose reports require a separate deliberate choice on the care plan.
- Shared-device profile PINs can be configured for each household profile. Protected profiles lock when the tab is hidden, after five minutes of inactivity, or through the manual lock action. A profile PIN is an extra gate before opening that profile through the family account; it is not an individual family-member sign-in. Authorized caregivers use their own accounts.
- The daily schedule can be printed as a reminder backup. Phone Clock alarms are another fallback; they do not update dose reports in the app.
- Appointment times are shown in the patient profile's time zone, including beside each visit time and in the appointment form.
- Family access settings show all invited members and the information shared across the household. Dose reports record the signed-in member who entered them.
- Medical record upload warns that malware scanning and an automatic retention policy are not configured. Users can remove OCR text before upload and delete an uploaded record from the record list.
- Non-production environments show a preview notice. The Terms and Privacy pages remain drafts until operator details and qualified privacy/legal review are complete.
- On a new patient profile, the care page opens with one pending dose, larger report buttons, and the full schedule one tap away. View choices are kept separately by profile on that device, and the patient view returns to one-dose mode when the screen is hidden. People can hear the next dose, medicine details, and appointment details using the browser’s built-in speech playback.
- A voice and text help guide answers common questions about using the care plan, reminders, profiles, sharing, records, and visits. It uses a fixed local answer guide without an AI API or API key. It does not provide medical advice; speech recognition availability and processing depend on the browser.
- A dose’s “I need help” choice clears any unconfirmed selection and explains that no report has been saved. It points the person to a family helper, medicine label, prescriber, or pharmacist as appropriate.
- Switching profiles asks the family to confirm the person’s name. A protected profile still requires its PIN. Profile lock controls remain available when a PIN is enabled.
- Family sharing settings describe each information type in plain language and apply choices across all patient profiles in the household.
- Optional profile PIN recovery through a one-time code sent to the verified account email.
- A persistent activity timeline with filters and older-event loading, scoped to active caregiver consent.
- Patient-only emergency contacts with primary contact selection and tap-to-call. These contacts are not shared with caregivers.
- Terms of Service and Privacy Policy pages. Both are marked as drafts and require operator and counsel review before launch.
- Account owners can download a ZIP export of profiles, care plan data, sharing settings, activity, and private medical record files. The export is delivered to the signed-in account and contains sensitive information.

## Closed-browser reminder setup

Closed-browser push is included in the source but stays inactive until it is configured. Generate VAPID keys with `npx web-push generate-vapid-keys`, set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, a valid operator `VAPID_SUBJECT`, and a random `CRON_SECRET` of at least 32 characters. Keep private values secret. Apply migrations 008 and 018 and configure a scheduler that can call `/api/push/dispatch` and `/api/reminders/email` every minute with `Authorization: Bearer <CRON_SECRET>`. Vercel Hobby schedules do not support this cadence; use a compatible plan or an external scheduler. For email, also set a verified Resend sender in `EMAIL_FROM` and `RESEND_API_KEY`. Patients opt in to email reminders per profile. Package expiry reminders are sent 30 days, 7 days, and on the entered expiry date. Stock batches without a package expiry date show that the date was not entered and do not receive expiry reminders. Enable device reminders per profile over HTTPS after delivery is configured. Delivery depends on browser and operating-system settings and network availability.

Medicine package expiry is tracked separately from the prescribed treatment end date. New stock added with a known expiry date is stored as its own batch. Taken dose reports remove stock from the earliest-dated batch first; corrections restore the affected batch when its original movement is available. Existing inventory is migrated to an “expiry not entered” batch for the family to reconcile. Expiry notices are informational only and do not assess whether medicine is safe to use.

## Email and account access

Email verification and password recovery use Neon Managed Better Auth email OTP. Neon’s shared sender is suitable for development; configure a dedicated email provider before production. Password reset codes are time-limited and rate-limited by the auth provider.

## Data migrations

Apply `database/018_expiry_batches_and_email_reminders.sql` after migrations 008 and 011 through 017. It creates pack-level stock batches, an email preference and delivery ledger, expiry push idempotency, and batch-aware stock updates. Existing stock is backfilled with unknown package expiry so the displayed aggregate is preserved. Review and apply it to the intended Neon branch before using the new stock and reminder controls.

The feature code and SQL migrations are included. The application cannot activate a migration on a database without its database credentials. Apply migrations 001–019 in order on a new database. For an existing database, apply any missing migrations, including:

- `database/008_web_push_reminders.sql` for subscriptions and idempotent push delivery.
- `database/009_care_activity_timeline.sql` for event history and triggers.
- `database/010_emergency_contacts.sql` for patient-owned emergency contacts.
- `database/011_household_profiles.sql` to create separate member profiles and move existing records into each account’s primary profile.
- `database/012_profile_sharing.sql` to make caregiver invitations and consent specific to a patient profile.
- `database/013_shared_device_profile_lock.sql` for optional profile PINs on shared devices.
- `database/014_dose_reporter_attribution.sql` to store the self-reported person label for dose reports.
- `database/015_fractional_stock_units.sql` to allow measured stock in mL and drops.
- `database/016_correctable_dose_reports.sql` to retain dose report correction history and reconcile stock when a report is corrected.
- `database/017_profile_scoped_emergency_contacts.sql` to allow a separate primary contact list for each patient profile in one family account.
- `database/019_household_wide_family_access.sql` for patient/family invitations, all-profile access after verified acceptance, and device-specific push subscriptions.

The UI shows a setup state when timeline or contact migrations are not present. The closed-browser sender returns a configuration/database error until its migration, secrets, and scheduler are ready. Dose report corrections require migration 016.

## Before production

This project source does not include VAPID keys, a cron secret, a dedicated email provider, or operator-specific legal details. Set up and verify database backups and restoration, malware scanning for uploaded files, account deletion and retention procedures, monitoring and incident response, and a formal privacy/security review appropriate to the service and jurisdiction. The Terms of Service and Privacy Policy contain explicit placeholders and are drafts, not finalized legal terms. Do not use the app for urgent care or rely on its notifications for emergency response.
