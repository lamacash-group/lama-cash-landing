/** Legacy compatibility exports. Authorization is now DB-backed. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function isEmailWhitelisted(_email?: string): Promise<boolean> {
  void _email;
  return false;
}
