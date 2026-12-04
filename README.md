# LambTech website

The site uses static HTML and a Vercel function. Run `python -m http.server 8000` from the repository and open `http://localhost:8000/` to review the pages locally. The early-access form needs the Vercel function and at least one of its two destinations to deliver a real request.

Meeting buttons lead to the request form. Each request goes to two places, each switched on by its own Vercel variables:

- **The LambTech Desk** (the CRM): the request appears under **Enquiries** at lambtechdb.vercel.app, where it is confirmed into a lead.
- **The Google relay**: a row in the Sheet and an email to `ceo@lambtech.in`.

The visitor sees the thank-you message when at least one of them accepted the request. The direct email link remains available as a backup.

## Saving requests in the LambTech Desk

Add three variables to the Vercel project (Production and Preview), then redeploy:

| Name | Value |
|---|---|
| `SUPABASE_URL` | `https://yxhnejjquxiretpxxxvm.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | the Desk's publishable key (public by design; it can only call `submit_enquiry`) |
| `ENQUIRY_INTAKE_SECRET` | the intake secret made with the Desk's `scripts/new-intake-secret.ps1`; only its hash is stored in the database |

Tests for the form function: `node --test tests/early-access.test.js` (no network; `tests/` is not deployed).

## Early-access delivery

1. Create or choose a private Google Sheet in the Google account LambTech will use to send notifications. Create an Apps Script project and copy in [the early-access integration](integrations/early-access.gs).
2. Generate a strong random secret. In Apps Script project settings, set the script properties `EARLY_ACCESS_SECRET` and `EARLY_ACCESS_SHEET_ID`. The sheet ID is the part of the Google Sheet URL between `/d/` and `/edit`. The script creates an **Early access** tab when it receives the first request.
3. [Deploy the script as a web app](https://developers.google.com/apps-script/guides/web#deploy_a_script_as_a_web_app). Select **Execute as me** and allow **Anyone** so Vercel can reach it. The script verifies each request against the shared secret before opening the spreadsheet or sending email.
4. Add `EARLY_ACCESS_SCRIPT_URL` (the deployment URL ending in `/exec`) and the matching `EARLY_ACCESS_SECRET` to the existing LambTech Vercel project. Add them to Preview too if the team wants to test a preview with the selected Sheet and inbox.
5. Submit one synthetic request from the deployed site. Confirm that the page shows the thank-you message, the Sheet has one row with an **Email sent** timestamp, and the notification reaches `ceo@lambtech.in`.

## Domain and analytics

- Keep both `lambtech.in` and `www.lambtech.in` attached to the Vercel project. The repository uses `www.lambtech.in` as the canonical domain, matching the existing Vercel redirect from `lambtech.in`.
- In the existing Plausible site settings for `lambtech.in`, confirm the `CTA Click` and `Form Submit` custom event goals. The site sends the form event after delivery is confirmed and excludes form field values from analytics.
- Before publishing, review the product and security claims, the founding rate offer and the privacy policy. Verify the hiring partner and X links from the deployed site.
