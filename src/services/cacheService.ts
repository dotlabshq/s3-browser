// ================================
// Cache Service - Redis Caching Helpers
// ================================

import { getRedisClient, redisKey, TTL } from "@/lib/redis";

/**
 * Cache key generators
 */
export const CacheKeys = {
  /** Permission check result */
  permission: (userId: string, path: string) =>
    redisKey("cache", "perm", userId, path.replace(/\//g, ":")),

  /** Folder listing */
  listing: (bucket: string, prefix: string) =>
    redisKey("cache", "listing", bucket, prefix.replace(/\//g, ":")),

  /** User session */
  session: (sessionId: string) => redisKey("session", sessionId),

  /** Permissions config */
  permissionsConfig: () => redisKey("permissions", "config"),

  /** Role permissions */
  rolePermissions: (roleName: string) =>
    redisKey("permissions", "role", roleName),

  /** User permission overrides */
  userPermissions: (email: string) =>
    redisKey("permissions", "user", email.toLowerCase()),

  /** All roles set */
  rolesSet: () => redisKey("permissions", "roles"),

  /** All users set */
  usersSet: () => redisKey("permissions", "users"),

  /** Sync status */
  syncStatus: () => redisKey("permissions", "sync", "status"),

  /** Default permissions */
  defaultPermissions: () => redisKey("permissions", "defaults"),
};

/**
 * Get a cached value
 */
export async function getCache<T>(key: string): Promise<T | null> {
  const redis = getRedisClient();
  const value = await redis.get(key);

  if (!value) return null;

  try {
    return JSON.parse(value) as T;
  } catch {
    return value as unknown as T;
  }
}

/**
 * Set a cached value with TTL
 */
export async function setCache<T>(
  key: string,
  value: T,
  ttlSeconds: number = TTL.PERMISSION_CACHE
): Promise<void> {
  const redis = getRedisClient();
  const serialized = typeof value === "string" ? value : JSON.stringify(value);

  if (ttlSeconds > 0) {
    await redis.setex(key, ttlSeconds, serialized);
  } else {
    await redis.set(key, serialized);
  }
}

/**
 * Delete a cached value
 */
export async function deleteCache(key: string): Promise<void> {
  const redis = getRedisClient();
  await redis.del(key);
}

/**
 * Delete multiple cached values by pattern
 */
export async function deleteCachePattern(pattern: string): Promise<number> {
  const redis = getRedisClient();
  const keys = await redis.keys(pattern);

  if (keys.length === 0) return 0;

  await redis.del(...keys);
  return keys.length;
}

/**
 * Invalidate all permission caches for a user
 */
export async function invalidateUserPermissionCache(
  userId: string
): Promise<number> {
  const pattern = redisKey("cache", "perm", userId, "*");
  return deleteCachePattern(pattern);
}

/**
 * Invalidate all listing caches
 */
export async function invalidateListingCache(): Promise<number> {
  const pattern = redisKey("cache", "listing", "*");
  return deleteCachePattern(pattern);
}

/**
 * Invalidate listing cache for a specific path
 */
export async function invalidatePathListingCache(
  bucket: string,
  prefix: string
): Promise<void> {
  const key = CacheKeys.listing(bucket, prefix);
  await deleteCache(key);

  // Also invalidate parent directory cache
  const parentPrefix = prefix.split("/").slice(0, -1).join("/");
  if (parentPrefix) {
    const parentKey = CacheKeys.listing(bucket, parentPrefix);
    await deleteCache(parentKey);
  }
}

/**
 * Get or set cache with a loader function
 */
export async function getOrSetCache<T>(
  key: string,
  loader: () => Promise<T>,
  ttlSeconds: number = TTL.PERMISSION_CACHE
): Promise<T> {
  // Try to get from cache first
  const cached = await getCache<T>(key);
  if (cached !== null) {
    return cached;
  }

  // Load the value
  const value = await loader();

  // Cache it
  await setCache(key, value, ttlSeconds);

  return value;
}

/**
 * Set multiple values in a hash
 */
export async function setHashMultiple(
  key: string,
  data: Record<string, string>,
  ttlSeconds?: number
): Promise<void> {
  const redis = getRedisClient();

  if (Object.keys(data).length === 0) return;

  await redis.hset(key, data);

  if (ttlSeconds && ttlSeconds > 0) {
    await redis.expire(key, ttlSeconds);
  }
}

/**
 * Get all values from a hash
 */
export async function getHashAll(
  key: string
): Promise<Record<string, string> | null> {
  const redis = getRedisClient();
  const data = await redis.hgetall(key);

  if (!data || Object.keys(data).length === 0) {
    return null;
  }

  return data;
}

/**
 * Get a single field from a hash
 */
export async function getHashField(
  key: string,
  field: string
): Promise<string | null> {
  const redis = getRedisClient();
  return redis.hget(key, field);
}

/**
 * Add to a sorted set (for audit logs)
 */
export async function addToSortedSet(
  key: string,
  score: number,
  member: string,
  maxSize?: number
): Promise<void> {
  const redis = getRedisClient();

  await redis.zadd(key, score, member);

  // Trim to max size if specified
  if (maxSize) {
    await redis.zremrangebyrank(key, 0, -(maxSize + 1));
  }
}

/**
 * Get range from sorted set
 */
export async function getSortedSetRange(
  key: string,
  start: number,
  stop: number,
  withScores: boolean = false
): Promise<string[]> {
  const redis = getRedisClient();

  if (withScores) {
    return redis.zrange(key, start, stop, "WITHSCORES");
  }

  return redis.zrange(key, start, stop);
}

/**
 * Add to a set
 */
export async function addToSet(key: string, ...members: string[]): Promise<void> {
  const redis = getRedisClient();
  await redis.sadd(key, ...members);
}

/**
 * Get all members of a set
 */
export async function getSetMembers(key: string): Promise<string[]> {
  const redis = getRedisClient();
  return redis.smembers(key);
}

/**
 * Check if a member exists in a set
 */
export async function isSetMember(key: string, member: string): Promise<boolean> {
  const redis = getRedisClient();
  const result = await redis.sismember(key, member);
  return result === 1;
}

/**
 * Clear all cache (use with caution!)
 */
export async function clearAllCache(): Promise<void> {
  const redis = getRedisClient();
  const keys = await redis.keys(redisKey("*"));

  if (keys.length > 0) {
    await redis.del(...keys);
  }

  console.log(`[Cache] Cleared ${keys.length} keys`);
}

/**
 * Get cache statistics
 */
export async function getCacheStats(): Promise<{
  totalKeys: number;
  permissionCacheKeys: number;
  listingCacheKeys: number;
  sessionKeys: number;
}> {
  const redis = getRedisClient();

  const [total, permissions, listings, sessions] = await Promise.all([
    redis.keys(redisKey("*")),
    redis.keys(redisKey("cache", "perm", "*")),
    redis.keys(redisKey("cache", "listing", "*")),
    redis.keys(redisKey("session", "*")),
  ]);

  return {
    totalKeys: total.length,
    permissionCacheKeys: permissions.length,
    listingCacheKeys: listings.length,
    sessionKeys: sessions.length,
  };
}
