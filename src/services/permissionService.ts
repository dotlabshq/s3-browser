// ================================
// Permission Service - RBAC/ACL Engine
// ================================

import { getRedisClient } from "@/lib/redis";
import { TTL } from "@/lib/redis";
import {
  CacheKeys,
  getCache,
  setCache,
  getOrSetCache,
} from "./cacheService";
import type { PermissionLevel } from "@/types";
import type {
  PermissionRule,
  RoleDefinition,
  UserPermissionOverride,
  PermissionCheckRequest,
  PermissionCheckResult,
  ResolvedPermission,
  CachedPermission,
  PERMISSION_HIERARCHY,
} from "@/types/permissions.types";
import { hasRequiredPermission } from "@/types/permissions.types";

/**
 * Match a path against a pattern with wildcard support
 * Patterns:
 * - "projects/*" matches "projects/alpha", "projects/alpha/src"
 * - "*" matches everything
 * - "shared/public/*" matches "shared/public/readme.md"
 */
function matchesPattern(path: string, pattern: string): boolean {
  // Normalize paths
  const normalizedPath = path.replace(/^\/+|\/+$/g, "").toLowerCase();
  const normalizedPattern = pattern.replace(/^\/+|\/+$/g, "").toLowerCase();

  // Exact match
  if (normalizedPath === normalizedPattern) {
    return true;
  }

  // Global wildcard
  if (normalizedPattern === "*") {
    return true;
  }

  // Prefix wildcard (e.g., "projects/*")
  if (normalizedPattern.endsWith("/*")) {
    const prefix = normalizedPattern.slice(0, -2);
    return (
      normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`)
    );
  }

  // Prefix match without wildcard (e.g., "projects/alpha" should match "projects/alpha/src")
  return normalizedPath.startsWith(`${normalizedPattern}/`);
}

/**
 * Get a role definition from Redis
 */
async function getRoleDefinition(
  roleName: string
): Promise<RoleDefinition | null> {
  const key = CacheKeys.rolePermissions(roleName);
  return getCache<RoleDefinition>(key);
}

/**
 * Get user permission overrides from Redis
 */
async function getUserOverrides(
  email: string
): Promise<UserPermissionOverride | null> {
  const key = CacheKeys.userPermissions(email.toLowerCase());
  return getCache<UserPermissionOverride>(key);
}

/**
 * Get default permissions from Redis
 */
async function getDefaultPermissions(): Promise<{ authenticated: { permissions: PermissionRule[] } } | null> {
  const key = CacheKeys.defaultPermissions();
  return getCache<{ authenticated: { permissions: PermissionRule[] } }>(key);
}

/**
 * Collect all matching permission rules for a path
 */
interface MatchedRule {
  level: PermissionLevel;
  priority: number;
  source: string;
  pattern: string;
}

async function collectMatchingRules(
  request: PermissionCheckRequest
): Promise<MatchedRule[]> {
  const matches: MatchedRule[] = [];
  const { path, roles, userId } = request;

  // 1. Check home directory first (highest implicit priority)
  if (path.toLowerCase().startsWith(`home/${request.username.toLowerCase()}/`) ||
      path.toLowerCase() === `home/${request.username.toLowerCase()}`) {
    matches.push({
      level: "OWNER",
      priority: 1000, // Highest priority
      source: "home",
      pattern: `home/${request.username}/*`,
    });
  }

  // 2. Check user-specific overrides
  const userOverrides = await getUserOverrides(userId);
  if (userOverrides) {
    for (const rule of userOverrides.permissions) {
      if (matchesPattern(path, rule.path)) {
        matches.push({
          level: rule.level,
          priority: userOverrides.priority,
          source: `user:${userId}`,
          pattern: rule.path,
        });
      }
    }
  }

  // 3. Check role-based permissions
  for (const roleName of roles) {
    const role = await getRoleDefinition(roleName);
    if (role) {
      for (const rule of role.permissions) {
        if (matchesPattern(path, rule.path)) {
          matches.push({
            level: rule.level,
            priority: role.priority,
            source: `role:${roleName}`,
            pattern: rule.path,
          });
        }
      }
    }
  }

  // 4. Check default permissions for authenticated users
  const defaults = await getDefaultPermissions();
  if (defaults?.authenticated?.permissions) {
    for (const rule of defaults.authenticated.permissions) {
      if (matchesPattern(path, rule.path)) {
        matches.push({
          level: rule.level,
          priority: 0, // Lowest priority
          source: "default",
          pattern: rule.path,
        });
      }
    }
  }

  return matches;
}

/**
 * Resolve the effective permission from matched rules
 * Higher priority wins
 */
function resolveFromMatches(matches: MatchedRule[]): ResolvedPermission | null {
  if (matches.length === 0) {
    return null;
  }

  // Sort by priority (highest first)
  matches.sort((a, b) => b.priority - a.priority);

  const winner = matches[0];
  return {
    level: winner.level,
    source: winner.source,
    priority: winner.priority,
    matchedPattern: winner.pattern,
  };
}

/**
 * Check permission for a user on a path
 * This is the main entry point for permission checks
 */
export async function checkPermission(
  request: PermissionCheckRequest
): Promise<PermissionCheckResult> {
  const cacheKey = CacheKeys.permission(request.userId, request.path);

  // Try to get from cache
  const cached = await getCache<CachedPermission>(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    const allowed = request.requiredLevel
      ? hasRequiredPermission(cached.level, request.requiredLevel)
      : cached.level !== null;

    return {
      allowed,
      level: cached.level,
      resolution: {
        level: cached.level,
        source: cached.source,
        priority: 0,
        matchedPattern: "(cached)",
      },
    };
  }

  // Collect and resolve permission rules
  const matches = await collectMatchingRules(request);
  const resolution = resolveFromMatches(matches);

  // Determine the result
  const level = resolution?.level || null;
  const allowed = request.requiredLevel
    ? hasRequiredPermission(level, request.requiredLevel)
    : level !== null;

  // Cache the result
  if (level) {
    const cachedPermission: CachedPermission = {
      level,
      source: resolution?.source || "unknown",
      cachedAt: Date.now(),
      expiresAt: Date.now() + TTL.PERMISSION_CACHE * 1000,
    };
    await setCache(cacheKey, cachedPermission, TTL.PERMISSION_CACHE);
  }

  return {
    allowed,
    level,
    resolution: resolution || undefined,
    denyReason: allowed ? undefined : "No matching permission rule found",
  };
}

/**
 * Check if a user has at least a specific permission level
 */
export async function hasPermission(
  request: Omit<PermissionCheckRequest, "requiredLevel"> & {
    requiredLevel: PermissionLevel;
  }
): Promise<boolean> {
  const result = await checkPermission(request);
  return result.allowed;
}

/**
 * Check if user can read a path (VIEWER or higher)
 */
export async function canRead(
  userId: string,
  username: string,
  roles: string[],
  path: string
): Promise<boolean> {
  return hasPermission({
    userId,
    username,
    roles,
    path,
    requiredLevel: "VIEWER",
  });
}

/**
 * Check if user can write to a path (EDITOR or higher)
 */
export async function canWrite(
  userId: string,
  username: string,
  roles: string[],
  path: string
): Promise<boolean> {
  return hasPermission({
    userId,
    username,
    roles,
    path,
    requiredLevel: "EDITOR",
  });
}

/**
 * Check if user can delete at a path (OWNER only)
 */
export async function canDelete(
  userId: string,
  username: string,
  roles: string[],
  path: string
): Promise<boolean> {
  return hasPermission({
    userId,
    username,
    roles,
    path,
    requiredLevel: "OWNER",
  });
}

/**
 * Get the permission level for a user on a path
 */
export async function getPermissionLevel(
  userId: string,
  username: string,
  roles: string[],
  path: string
): Promise<PermissionLevel | null> {
  const result = await checkPermission({
    userId,
    username,
    roles,
    path,
  });
  return result.level;
}

/**
 * Check permissions for multiple paths at once
 * Returns a map of path -> permission level
 */
export async function checkMultiplePaths(
  userId: string,
  username: string,
  roles: string[],
  paths: string[]
): Promise<Map<string, PermissionLevel | null>> {
  const results = new Map<string, PermissionLevel | null>();

  // Check permissions in parallel
  const checks = paths.map(async (path) => {
    const result = await checkPermission({
      userId,
      username,
      roles,
      path,
    });
    return { path, level: result.level };
  });

  const resolved = await Promise.all(checks);

  for (const { path, level } of resolved) {
    results.set(path, level);
  }

  return results;
}

/**
 * Get all paths a user has access to (based on their roles)
 * Returns the patterns, not actual files
 */
export async function getAccessiblePatterns(
  userId: string,
  username: string,
  roles: string[]
): Promise<Array<{ pattern: string; level: PermissionLevel; source: string }>> {
  const patterns: Array<{ pattern: string; level: PermissionLevel; source: string }> = [];

  // Home directory
  patterns.push({
    pattern: `home/${username}/*`,
    level: "OWNER",
    source: "home",
  });

  // User-specific overrides
  const userOverrides = await getUserOverrides(userId);
  if (userOverrides) {
    for (const rule of userOverrides.permissions) {
      patterns.push({
        pattern: rule.path,
        level: rule.level,
        source: `user:${userId}`,
      });
    }
  }

  // Role-based permissions
  for (const roleName of roles) {
    const role = await getRoleDefinition(roleName);
    if (role) {
      for (const rule of role.permissions) {
        patterns.push({
          pattern: rule.path,
          level: rule.level,
          source: `role:${roleName}`,
        });
      }
    }
  }

  // Default permissions
  const defaults = await getDefaultPermissions();
  if (defaults?.authenticated?.permissions) {
    for (const rule of defaults.authenticated.permissions) {
      patterns.push({
        pattern: rule.path,
        level: rule.level,
        source: "default",
      });
    }
  }

  return patterns;
}

/**
 * Filter a list of paths to only those the user can access
 */
export async function filterAccessiblePaths(
  userId: string,
  username: string,
  roles: string[],
  paths: string[],
  requiredLevel: PermissionLevel = "VIEWER"
): Promise<string[]> {
  const permissionMap = await checkMultiplePaths(
    userId,
    username,
    roles,
    paths
  );

  return paths.filter((path) => {
    const level = permissionMap.get(path);
    return hasRequiredPermission(level ?? null, requiredLevel);
  });
}
