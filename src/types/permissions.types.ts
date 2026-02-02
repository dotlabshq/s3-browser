// ================================
// Permission System Types
// ================================

import type { PermissionLevel } from "./index";

/**
 * A single permission rule
 */
export interface PermissionRule {
  /** Path pattern (supports wildcards like 'projects/*') */
  path: string;
  /** Permission level granted */
  level: PermissionLevel;
  /** Human-readable description */
  description?: string;
}

/**
 * Role definition with permissions
 */
export interface RoleDefinition {
  /** Priority for conflict resolution (higher wins) */
  priority: number;
  /** List of permission rules for this role */
  permissions: PermissionRule[];
}

/**
 * User-specific permission overrides
 */
export interface UserPermissionOverride {
  /** Priority for conflict resolution (higher wins) */
  priority: number;
  /** List of permission rules for this user */
  permissions: PermissionRule[];
}

/**
 * Default permissions for authenticated users
 */
export interface DefaultPermissions {
  authenticated: {
    permissions: PermissionRule[];
  };
}

/**
 * Complete permissions.yaml structure
 */
export interface PermissionsConfig {
  /** Schema version */
  version: string;
  /** Last update timestamp */
  updated_at: string;
  /** Role-based permissions */
  roles: Record<string, RoleDefinition>;
  /** User-specific overrides */
  users: Record<string, UserPermissionOverride>;
  /** Default permissions */
  defaults: DefaultPermissions;
}

/**
 * Resolved permission with metadata
 */
export interface ResolvedPermission {
  /** The permission level */
  level: PermissionLevel;
  /** Source of this permission (role name, user email, 'home', 'default') */
  source: string;
  /** Priority of the matched rule */
  priority: number;
  /** The path pattern that matched */
  matchedPattern: string;
}

/**
 * Permission check request
 */
export interface PermissionCheckRequest {
  /** User's email or ID */
  userId: string;
  /** User's username */
  username: string;
  /** User's roles */
  roles: string[];
  /** Path to check permission for */
  path: string;
  /** Required permission level (optional, for checking if user has at least this level) */
  requiredLevel?: PermissionLevel;
}

/**
 * Permission check result
 */
export interface PermissionCheckResult {
  /** Whether access is allowed */
  allowed: boolean;
  /** The resolved permission level (null if no access) */
  level: PermissionLevel | null;
  /** Details about how the permission was resolved */
  resolution?: ResolvedPermission;
  /** Reason for denial (if not allowed) */
  denyReason?: string;
}

/**
 * Cached permission entry in Redis
 */
export interface CachedPermission {
  /** The permission level */
  level: PermissionLevel;
  /** Source of this permission */
  source: string;
  /** When this cache entry was created */
  cachedAt: number;
  /** When this cache entry expires */
  expiresAt: number;
}

/**
 * Permission sync status
 */
export interface PermissionSyncStatus {
  /** Whether sync was successful */
  success: boolean;
  /** Timestamp of last sync */
  lastSyncAt: Date;
  /** Number of roles synced */
  rolesCount: number;
  /** Number of user overrides synced */
  usersCount: number;
  /** Config version synced */
  version: string;
  /** Error message if sync failed */
  error?: string;
}

/**
 * Redis key patterns for permissions
 */
export const PERMISSION_KEYS = {
  /** Config hash */
  CONFIG: "permissions:config",
  /** Role definitions */
  ROLE: (roleName: string) => `permissions:role:${roleName}`,
  /** User overrides */
  USER: (email: string) => `permissions:user:${email}`,
  /** Cached permission check */
  CACHE: (userId: string, path: string) => `permissions:cache:${userId}:${path}`,
  /** Sync status */
  SYNC_STATUS: "permissions:sync:status",
  /** All roles set */
  ROLES_SET: "permissions:roles",
  /** All users set */
  USERS_SET: "permissions:users",
} as const;

/**
 * Permission level hierarchy (for comparison)
 */
export const PERMISSION_HIERARCHY: Record<PermissionLevel, number> = {
  VIEWER: 1,
  EDITOR: 2,
  OWNER: 3,
} as const;

/**
 * Check if a permission level meets the required level
 */
export function hasRequiredPermission(
  actual: PermissionLevel | null,
  required: PermissionLevel
): boolean {
  if (!actual) return false;
  return PERMISSION_HIERARCHY[actual] >= PERMISSION_HIERARCHY[required];
}

/**
 * Get the higher of two permission levels
 */
export function getHigherPermission(
  a: PermissionLevel | null,
  b: PermissionLevel | null
): PermissionLevel | null {
  if (!a) return b;
  if (!b) return a;
  return PERMISSION_HIERARCHY[a] >= PERMISSION_HIERARCHY[b] ? a : b;
}
