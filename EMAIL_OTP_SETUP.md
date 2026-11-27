# OYSTER sign-in and password recovery

The existing Lovable Cloud authentication service creates an email/password account immediately. The sign-up screen opens Home when Auth returns the new session. Google sign-in requests account selection. Settings displays the email attached to the active session.

Forgot password requests a recovery link for the entered address. Change password in Settings sends the same link to the signed-in email. Both use the managed authentication sender. Open the latest email link to choose a new password. A normal session or a visit to the recovery URL alone does not open the new-password form.

The app requests a recovery redirect to `/auth?mode=recovery` at the origin where the user requested the email. Keep the intended preview and published origins on the authentication service’s redirect allowlist. Delivery failures and rate limits can be investigated in the managed authentication and email logs.
