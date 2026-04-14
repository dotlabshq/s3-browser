// ================================
// Audit Service - Audit Logging
// ================================

import { getRedisClient, redisKey, TTL } from "@/lib/redis";
import { addToSortedSet, getSortedSetRange } from "./cacheService";
import type { AuditLogEntry, FileOperation } from "@/types";

/**
 * Generate a unique ID for audit entries
 */
function generateId(): string {
  return crypto.randomUUID();
}

/**
 * Audit log Redis key patterns
 */
const AuditKeys = {
  /** User's audit log (sorted set by timestamp) */
  userLog: (userId: string) => redisKey("audit", "user", userId),

  /** Global audit log (sorted set by timestamp) */
  globalLog: () => redisKey("audit", "global"),

  /** Path-specific audit log */
  pathLog: (path: string) =>
    redisKey("audit", "path", path.replace(/\//g, ":")),

  /** Audit entry details */
  entry: (entryId: string) => redisKey("audit", "entry", entryId),
};

/**
 * Maximum number of audit entries to keep per user
 */
const MAX_USER_AUDIT_ENTRIES = 1000;

/**
 * Maximum number of global audit entries
 */
const MAX_GLOBAL_AUDIT_ENTRIES = 10000;

/**
 * Create an audit log entry
 */
export async function logAudit(
  userId: string,
  username: string,
  operation: FileOperation,
  path: string,
  options: {
    destinationPath?: string;
    success?: boolean;
    errorMessage?: string;
    metadata?: Record<string, unknown>;
  } = {}
): Promise<AuditLogEntry> {
  const now = new Date();
  const timestamp = now.getTime();

  const entry: AuditLogEntry = {
    id: generateId(),
    timestamp: now,
    userId,
    username,
    operation,
    path,
    destinationPath: options.destinationPath,
    success: options.success ?? true,
    errorMessage: options.errorMessage,
    metadata: options.metadata,
  };

  // Serialize entry
  const serialized = JSON.stringify(entry);

  try {
    const redis = getRedisClient();

    // Store entry details with TTL
    await redis.setex(AuditKeys.entry(entry.id), TTL.AUDIT_LOG, serialized);

    // Add to user's audit log
    await addToSortedSet(
      AuditKeys.userLog(userId),
      timestamp,
      entry.id,
      MAX_USER_AUDIT_ENTRIES
    );

    // Add to global audit log
    await addToSortedSet(
      AuditKeys.globalLog(),
      timestamp,
      entry.id,
      MAX_GLOBAL_AUDIT_ENTRIES
    );

    // Add to path-specific log (for tracking file history)
    await addToSortedSet(AuditKeys.pathLog(path), timestamp, entry.id, 100);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[Audit] Redis logging skipped: ${message}`);
  }

  console.log(
    `[Audit] ${username} ${operation} ${path}${entry.success ? "" : " (FAILED)"}`
  );

  return entry;
}

/**
 * Get audit entries from a sorted set
 */
async function getAuditEntries(
  key: string,
  limit: number = 50,
  offset: number = 0
): Promise<AuditLogEntry[]> {
  const redis = getRedisClient();

  // Get entry IDs (newest first)
  const entryIds = await redis.zrevrange(key, offset, offset + limit - 1);

  if (entryIds.length === 0) {
    return [];
  }

  // Fetch entry details
  const entries: AuditLogEntry[] = [];
  for (const id of entryIds) {
    const data = await redis.get(AuditKeys.entry(id));
    if (data) {
      try {
        const entry = JSON.parse(data) as AuditLogEntry;
        entry.timestamp = new Date(entry.timestamp);
        entries.push(entry);
      } catch {
        // Skip invalid entries
      }
    }
  }

  return entries;
}

/**
 * Get audit logs for a specific user
 */
export async function getUserAuditLogs(
  userId: string,
  limit: number = 50,
  offset: number = 0
): Promise<AuditLogEntry[]> {
  return getAuditEntries(AuditKeys.userLog(userId), limit, offset);
}

/**
 * Get global audit logs
 */
export async function getGlobalAuditLogs(
  limit: number = 50,
  offset: number = 0
): Promise<AuditLogEntry[]> {
  return getAuditEntries(AuditKeys.globalLog(), limit, offset);
}

/**
 * Get audit logs for a specific path
 */
export async function getPathAuditLogs(
  path: string,
  limit: number = 50,
  offset: number = 0
): Promise<AuditLogEntry[]> {
  return getAuditEntries(AuditKeys.pathLog(path), limit, offset);
}

/**
 * Get audit logs by operation type
 */
export async function getAuditLogsByOperation(
  operation: FileOperation,
  limit: number = 50
): Promise<AuditLogEntry[]> {
  // Get recent global logs and filter by operation
  const allLogs = await getGlobalAuditLogs(limit * 2);
  return allLogs.filter((log) => log.operation === operation).slice(0, limit);
}

/**
 * Get failed operations
 */
export async function getFailedOperations(
  limit: number = 50
): Promise<AuditLogEntry[]> {
  const allLogs = await getGlobalAuditLogs(limit * 2);
  return allLogs.filter((log) => !log.success).slice(0, limit);
}

/**
 * Count audit entries for a user
 */
export async function countUserAuditEntries(userId: string): Promise<number> {
  const redis = getRedisClient();
  return redis.zcard(AuditKeys.userLog(userId));
}

/**
 * Count global audit entries
 */
export async function countGlobalAuditEntries(): Promise<number> {
  const redis = getRedisClient();
  return redis.zcard(AuditKeys.globalLog());
}

/**
 * Get audit statistics
 */
export async function getAuditStats(): Promise<{
  totalEntries: number;
  recentFailures: number;
  operationCounts: Record<FileOperation, number>;
}> {
  const globalLogs = await getGlobalAuditLogs(1000);

  const operationCounts: Record<FileOperation, number> = {
    LIST: 0,
    UPLOAD: 0,
    DOWNLOAD: 0,
    CREATE_FOLDER: 0,
    RENAME: 0,
    DELETE: 0,
    COPY: 0,
    MOVE: 0,
  };

  let recentFailures = 0;

  for (const log of globalLogs) {
    operationCounts[log.operation]++;
    if (!log.success) {
      recentFailures++;
    }
  }

  return {
    totalEntries: globalLogs.length,
    recentFailures,
    operationCounts,
  };
}

/**
 * Search audit logs
 */
export async function searchAuditLogs(query: {
  userId?: string;
  path?: string;
  operation?: FileOperation;
  startDate?: Date;
  endDate?: Date;
  limit?: number;
}): Promise<AuditLogEntry[]> {
  const limit = query.limit || 50;

  // Determine which log to search
  let logs: AuditLogEntry[];
  if (query.userId) {
    logs = await getUserAuditLogs(query.userId, limit * 2);
  } else if (query.path) {
    logs = await getPathAuditLogs(query.path, limit * 2);
  } else {
    logs = await getGlobalAuditLogs(limit * 2);
  }

  // Filter by criteria
  return logs
    .filter((log) => {
      if (query.operation && log.operation !== query.operation) {
        return false;
      }
      if (query.startDate && log.timestamp < query.startDate) {
        return false;
      }
      if (query.endDate && log.timestamp > query.endDate) {
        return false;
      }
      if (query.path && !log.path.includes(query.path)) {
        return false;
      }
      return true;
    })
    .slice(0, limit);
}

/**
 * Delete old audit entries (cleanup job)
 */
export async function cleanupOldAuditEntries(
  daysToKeep: number = 30
): Promise<number> {
  const redis = getRedisClient();
  const cutoffTimestamp = Date.now() - daysToKeep * 24 * 60 * 60 * 1000;

  // Remove old entries from global log
  const removed = await redis.zremrangebyscore(
    AuditKeys.globalLog(),
    "-inf",
    cutoffTimestamp
  );

  console.log(`[Audit] Cleaned up ${removed} old audit entries`);

  return removed;
}

/**
 * Shorthand audit logging functions
 */
export const audit = {
  list: (userId: string, username: string, path: string) =>
    logAudit(userId, username, "LIST", path),

  upload: (userId: string, username: string, path: string) =>
    logAudit(userId, username, "UPLOAD", path),

  download: (userId: string, username: string, path: string) =>
    logAudit(userId, username, "DOWNLOAD", path),

  createFolder: (userId: string, username: string, path: string) =>
    logAudit(userId, username, "CREATE_FOLDER", path),

  rename: (
    userId: string,
    username: string,
    oldPath: string,
    newPath: string
  ) =>
    logAudit(userId, username, "RENAME", oldPath, {
      destinationPath: newPath,
    }),

  delete: (userId: string, username: string, path: string) =>
    logAudit(userId, username, "DELETE", path),

  copy: (userId: string, username: string, source: string, destination: string) =>
    logAudit(userId, username, "COPY", source, {
      destinationPath: destination,
    }),

  move: (userId: string, username: string, source: string, destination: string) =>
    logAudit(userId, username, "MOVE", source, {
      destinationPath: destination,
    }),

  error: (
    userId: string,
    username: string,
    operation: FileOperation,
    path: string,
    errorMessage: string
  ) =>
    logAudit(userId, username, operation, path, {
      success: false,
      errorMessage,
    }),
};
