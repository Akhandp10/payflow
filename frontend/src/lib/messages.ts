/** Codes that the server adds to the address after a visit to Google, in plain words. */
const ERRORS: Record<string, string> = {
  google_cancelled: 'You cancelled the Google login. Nothing was changed.',
  google_unverified: 'Google has not verified this email address yet. Verify it with Google, or use a password.',
  google_email_exists:
    'This email already has a PayFlow account. Log in with your password, then link Google in Settings.',
  google_expired: 'The Google login took too long or was opened twice. Please try again.',
  google_failed: 'Google login did not work. Please try again.',
  google_in_use: 'This Google account already belongs to another PayFlow merchant.',
  google_already_linked: 'A different Google account is already linked. Unlink it first.',
  session_expired: 'You were logged out because your session ended. Please log in again.',
};

/** Unknown codes show nothing, so nobody can put their own text on our page with a link. */
export function errorMessage(code: string | null): string | undefined {
  return code !== null && Object.hasOwn(ERRORS, code) ? ERRORS[code] : undefined;
}
