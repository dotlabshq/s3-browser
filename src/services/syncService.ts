// ================================
// Sync Service - YAML to Redis Sync
// ================================

import { readFileSync } from "fs";
import { resolve } from "path";
import YAML from "yaml";
import { getRedisClient, redisKey } from "@/lib/redis";
import {
  CacheKeys,
  setCache,
  setHashMultiple,
  addToSet,
  deleteCache,
  deleteCachePattern,
} from "./cacheService";
import type {
  PermissionsConfig,
  RoleDefinition,
  UserPermissionOverride,
  PermissionSyncStatus,
} from "@/types/permissions.types";

/**
 * Default path to permissions.yaml
 */
const DEFAULT_PERMISSIONS_PATH = resolve(process.cwd(), "permissions.yaml");

/**
 * Load permissions.yaml file
 */
export function loadPermissionsFile(
  filePath: string = DEFAULT_PERMISSIONS_PATH
): PermissionsConfig {
  try {
    const content = readFileSync(filePath, "utf-8");
    const config = YAML.parse(content) as PermissionsConfig;

    // Validate required fields
    if (!config.version) {
      throw new Error("Missing 'version' field in permissions.yaml");
    }

    if (!config.roles) {
      throw new Error("Missing 'roles' field in permissions.yaml");
    }

    return config;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(`Permissions file not found: ${filePath}`);
    }
    throw error;
  }
}

/**
 * Sync a role definition to Redis
 */
async function syncRole(
  roleName: string,
  role: RoleDefinition
): Promise<void> {
  const key = CacheKeys.rolePermissions(roleName);

  // Store role as JSON
  await setCache(key, role, 0); // No TTL - permanent until next sync

  // Add to roles set
  await addToSet(CacheKeys.rolesSet(), roleName);
}

/**
 * Sync a user's permission overrides to Redis
 */
async function syncUserOverrides(
  email: string,
  overrides: UserPermissionOverride
): Promise<void> {
  const key = CacheKeys.userPermissions(email);

  // Store user overrides as JSON
  await setCache(key, overrides, 0); // No TTL - permanent until next sync

  // Add to users set
  await addToSet(CacheKeys.usersSet(), email.toLowerCase());
}

/**
 * Sync default permissions to Redis
 */
async function syncDefaults(
  defaults: PermissionsConfig["defaults"]
): Promise<void> {
  const key = CacheKeys.defaultPermissions();
  await setCache(key, defaults, 0);
}

/**
 * Clear existing permission data before sync
 */
async function clearExistingPermissions(): Promise<void> {
  const redis = getRedisClient();

  // Get all existing roles and users
  const [roles, users] = await Promise.all([
    redis.smembers(CacheKeys.rolesSet()),
    redis.smembers(CacheKeys.usersSet()),
  ]);

  // Delete all role permissions
  for (const role of roles) {
    await deleteCache(CacheKeys.rolePermissions(role));
  }

  // Delete all user overrides
  for (const user of users) {
    await deleteCache(CacheKeys.userPermissions(user));
  }

  // Delete sets and defaults
  await Promise.all([
    deleteCache(CacheKeys.rolesSet()),
    deleteCache(CacheKeys.usersSet()),
    deleteCache(CacheKeys.defaultPermissions()),
    deleteCache(CacheKeys.permissionsConfig()),
  ]);

  // Invalidate all permission caches
  await deleteCachePattern(redisKey("cache", "perm", "*"));
}

/**
 * Sync permissions.yaml to Redis
 */
export async function syncPermissions(
  filePath: string = DEFAULT_PERMISSIONS_PATH
): Promise<PermissionSyncStatus> {
  const startTime = Date.now();

  try {
    console.log("[Sync] Loading permissions file:", filePath);

    // Load the YAML file
    const config = loadPermissionsFile(filePath);

    console.log("[Sync] Clearing existing permissions...");

    // Clear existing data
    await clearExistingPermissions();

    console.log("[Sync] Syncing roles...");

    // Sync roles
    const roleNames = Object.keys(config.roles || {});
    for (const roleName of roleNames) {
      await syncRole(roleName, config.roles[roleName]);
    }

    console.log("[Sync] Syncing user overrides...");

    // Sync user overrides
    const userEmails = Object.keys(config.users || {});
    for (const email of userEmails) {
      await syncUserOverrides(email, config.users[email]);
    }

    console.log("[Sync] Syncing defaults...");

    // Sync defaults
    if (config.defaults) {
      await syncDefaults(config.defaults);
    }

    // Store config metadata
    await setCache(
      CacheKeys.permissionsConfig(),
      {
        version: config.version,
        updated_at: config.updated_at,
        synced_at: new Date().toISOString(),
      },
      0
    );

    const status: PermissionSyncStatus = {
      success: true,
      lastSyncAt: new Date(),
      rolesCount: roleNames.length,
      usersCount: userEmails.length,
      version: config.version,
    };

    // Store sync status
    await setCache(CacheKeys.syncStatus(), status, 0);

    const duration = Date.now() - startTime;
    console.log(
      `[Sync] Completed successfully in ${duration}ms. Roles: ${roleNames.length}, Users: ${userEmails.length}`
    );

    return status;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);

    console.error("[Sync] Failed:", errorMessage);

    const status: PermissionSyncStatus = {
      success: false,
      lastSyncAt: new Date(),
      rolesCount: 0,
      usersCount: 0,
      version: "unknown",
      error: errorMessage,
    };

    // Store failed sync status
    await setCache(CacheKeys.syncStatus(), status, 0);

    return status;
  }
}

/**
 * Get the last sync status
 */
export async function getSyncStatus(): Promise<PermissionSyncStatus | null> {
  const redis = getRedisClient();
  const status = await redis.get(CacheKeys.syncStatus());

  if (!status) return null;

  try {
    return JSON.parse(status) as PermissionSyncStatus;
  } catch {
    return null;
  }
}

/**
 * Check if permissions are synced
 */
export async function isPermissionsSynced(): Promise<boolean> {
  const status = await getSyncStatus();
  return status?.success === true;
}

/**
 * Validate permissions.yaml without syncing
 */
export function validatePermissionsFile(
  filePath: string = DEFAULT_PERMISSIONS_PATH
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  try {
    const config = loadPermissionsFile(filePath);

    // Validate version
    if (!config.version) {
      errors.push("Missing 'version' field");
    }

    // Validate roles
    if (config.roles) {
      for (const [roleName, role] of Object.entries(config.roles)) {
        if (typeof role.priority !== "number") {
          errors.push(`Role '${roleName}' missing 'priority' field`);
        }

        if (!Array.isArray(role.permissions)) {
          errors.push(`Role '${roleName}' missing 'permissions' array`);
        } else {
          for (let i = 0; i < role.permissions.length; i++) {
            const perm = role.permissions[i];
            if (!perm.path) {
              errors.push(
                `Role '${roleName}' permission ${i + 1} missing 'path'`
              );
            }
            if (!["OWNER", "EDITOR", "VIEWER"].includes(perm.level)) {
              errors.push(
                `Role '${roleName}' permission ${i + 1} invalid 'level': ${perm.level}`
              );
            }
          }
        }
      }
    }

    // Validate users
    if (config.users) {
      for (const [email, user] of Object.entries(config.users)) {
        if (typeof user.priority !== "number") {
          errors.push(`User '${email}' missing 'priority' field`);
        }

        if (!Array.isArray(user.permissions)) {
          errors.push(`User '${email}' missing 'permissions' array`);
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  } catch (error) {
    return {
      valid: false,
      errors: [error instanceof Error ? error.message : String(error)],
    };
  }
}

/**
 * Load permissions config from a YAML string (for testing or API input)
 */
export function parsePermissionsYaml(yamlContent: string): PermissionsConfig {
  return YAML.parse(yamlContent) as PermissionsConfig;
}

/**
 * Sync permissions from a YAML string (for API usage)
 */
export async function syncPermissionsFromString(
  yamlContent: string
): Promise<PermissionSyncStatus> {
  const config = parsePermissionsYaml(yamlContent);

  // Clear existing data
  await clearExistingPermissions();

  // Sync roles
  const roleNames = Object.keys(config.roles || {});
  for (const roleName of roleNames) {
    await syncRole(roleName, config.roles[roleName]);
  }

  // Sync user overrides
  const userEmails = Object.keys(config.users || {});
  for (const email of userEmails) {
    await syncUserOverrides(email, config.users[email]);
  }

  // Sync defaults
  if (config.defaults) {
    await syncDefaults(config.defaults);
  }

  // Store config metadata
  await setCache(
    CacheKeys.permissionsConfig(),
    {
      version: config.version,
      updated_at: config.updated_at,
      synced_at: new Date().toISOString(),
    },
    0
  );

  const status: PermissionSyncStatus = {
    success: true,
    lastSyncAt: new Date(),
    rolesCount: roleNames.length,
    usersCount: userEmails.length,
    version: config.version,
  };

  await setCache(CacheKeys.syncStatus(), status, 0);

  return status;
}
