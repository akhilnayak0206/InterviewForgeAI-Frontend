/** Every email is sent in this one form. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
