export function authErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "Something went wrong. Please try again.";
  if (/email not confirmed/i.test(message)) return "Check your inbox for the account confirmation email.";
  if (/invalid login credentials/i.test(message)) return "Email or password is incorrect. You can use Forgot password to reset it.";
  if (/already registered|already been registered/i.test(message)) return "This email already has an account. Sign in or use Forgot password.";
  if (/rate limit|too many|after \d+ seconds/i.test(message)) return "Too many requests. Please wait a minute before trying again.";
  if (/fetch|network/i.test(message)) return "Could not reach sign-in. Check your internet connection and try again.";
  return message;
}