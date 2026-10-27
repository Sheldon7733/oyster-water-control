export function authErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "Something went wrong. Please try again.";
  if (/email not confirmed/i.test(message)) return "Verify your email before signing in. Use Resend confirmation below if needed.";
  if (/invalid login credentials/i.test(message)) return "Email or password is incorrect. If you just registered, confirm your email first.";
  if (/already registered|already been registered/i.test(message)) return "This email already has an account. Sign in, or resend confirmation if it is not verified.";
  if (/rate limit|too many|after \d+ seconds/i.test(message)) return "Too many requests. Please wait a minute before trying again.";
  if (/fetch|network/i.test(message)) return "Could not reach sign-in. Check your internet connection and try again.";
  return message;
}