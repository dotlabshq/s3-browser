// ================================
// Redis Client Singleton
// ================================

import Redis from "ioredis";

/**
 * Redis client singleton instance
 */
let redis: Redis | null = null;

/**
 * Get Redis client instance
 * Creates a new connection if one doesn't exist
 */
export function getRedisClient(): Redis {
  if (!redis) {
    const redisUrl = process.env.REDIS_URL;

    if (!redisUrl) {
      throw new Error("REDIS_URL environment variable is not set");
    }

    redis = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      retryStrategy(times) {
        const delay = Math.min(times * 50, 2000);
        return delay;
      },
      // Enable lazy connect to avoid blocking startup
      lazyConnect: true,
    });

    redis.on("error", (error) => {
      console.error("[Redis] Connection error:", error.message);
    });

    redis.on("connect", () => {
      console.log("[Redis] Connected successfully");
    });

    redis.on("ready", () => {
      console.log("[Redis] Ready to accept commands");
    });

    redis.on("close", () => {
      console.log("[Redis] Connection closed");
    });
  }

  return redis;
}

/**
 * Disconnect Redis client
 * Useful for graceful shutdown
 */
export async function disconnectRedis(): Promise<void> {
  if (redis) {
    await redis.quit();
    redis = null;
    console.log("[Redis] Disconnected");
  }
}

/**
 * Check if Redis is connected
 */
export function isRedisConnected(): boolean {
  return redis?.status === "ready";
}

/**
 * Redis key prefix for this application
 */
export const REDIS_PREFIX = "s3browser:";

/**
 * Build a prefixed Redis key
 */
export function redisKey(...parts: string[]): string {
  return REDIS_PREFIX + parts.join(":");
}

/**
 * Default TTL values (in seconds)
 */
export const TTL = {
  /** Permission cache: 5 minutes */
  PERMISSION_CACHE: 5 * 60,
  /** Folder listing cache: 30 seconds */
  LISTING_CACHE: 30,
  /** Session: 1 hour */
  SESSION: 60 * 60,
  /** Audit log retention: 30 days */
  AUDIT_LOG: 30 * 24 * 60 * 60,
} as const;

// Export the Redis type for use elsewhere
export type { Redis };
