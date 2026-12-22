/** Single source of administrator rights: the account IDs in ADMIN_USER_IDS.
 * users.role is history and never grants access, except for local demo fixtures. */

// Fixture data must be explicitly selected; production always uses real accounts.
export const DEMO_MODE = process.env.REFVOX_AUTH_MODE === 'demo' && process.env.NODE_ENV !== 'production';

/** Read on every call so no caller can keep an older copy of the list. */
export function adminUserIds(env = process.env.ADMIN_USER_IDS || ''): Set<string> {
  return new Set(env.split(',').map(id => id.trim()).filter(Boolean));
}

export function isAdminUser(userId: string): boolean {
  return adminUserIds().has(userId);
}

export function effectiveRole(user: { id: unknown; role: unknown; is_demo: unknown }, fixtures = DEMO_MODE): 'user' | 'admin' {
  return isAdminUser(String(user.id)) || (fixtures && Boolean(user.is_demo) && user.role === 'admin') ? 'admin' : 'user';
}
