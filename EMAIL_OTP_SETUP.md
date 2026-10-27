# OYSTER email OTP setup

The app signup screen now expects an email one-time password (OTP) instead of asking the user to click a confirmation link. The frontend uses Supabase Auth `verifyOtp` with type `signup`.

## Required Supabase dashboard configuration

1. Open the Supabase project used by this app.
2. Go to **Authentication → Email Templates → Confirm signup**.
3. Change the template so it displays `{{ .Token }}` rather than linking to `{{ .ConfirmationURL }}`. Example:

   Subject: `Your OYSTER verification code`

   HTML body:

   ```html
   <h2>Verify your OYSTER account</h2>
   <p>Enter this one-time code in the OYSTER app to verify your email:</p>
   <p style="font-size:28px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
   <p>If you did not create this account, you can ignore this email.</p>
   ```

4. Save the template. Use a configured SMTP provider in **Authentication → SMTP Settings** for reliable delivery; the app cannot make Supabase deliver email if email sending is not configured or is rate-limited.
5. Test with a new email address. Existing unverified accounts may need the resend-code action; codes expire and resend is rate-limited.

## Notes

- The app accepts a 6–8 digit code to allow for Supabase template/version differences; Supabase's common email OTP template uses a 6-digit token.
- This app change does not configure SMTP, change Supabase dashboard settings, or prove delivery. Check Supabase Auth logs and the mail provider's logs if no email arrives.
- The signup confirmation template controls signup verification. The Magic Link template controls passwordless email sign-in; changing one does not necessarily change the other.
