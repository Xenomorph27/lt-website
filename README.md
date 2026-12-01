# LambTech website

The site uses static HTML and a Vercel function. Run `python -m http.server 8000` from the repository and open `http://localhost:8000/` to review the pages locally. The early-access form needs the Vercel function and Google integration to deliver a real request.

The meeting and inquiry links open drafts addressed to `ceo@lambtech.in` in the visitor's email app. A meeting draft prompts the visitor to suggest a time and time zone. The visitor sends the email.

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
