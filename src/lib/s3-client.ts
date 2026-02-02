// ================================
// S3/MinIO Client Singleton
// ================================

import { S3Client } from "@aws-sdk/client-s3";
import type { BucketConfig, ResolvedPath } from "@/types";

/**
 * S3 client singleton instance
 */
let s3Client: S3Client | null = null;

/**
 * Get S3/MinIO client instance
 * Creates a new client if one doesn't exist
 */
export function getS3Client(): S3Client {
  if (!s3Client) {
    const endpoint = process.env.S3_ENDPOINT;
    const region = process.env.S3_REGION || "us-east-1";
    const accessKeyId = process.env.S3_ACCESS_KEY_ID;
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;

    if (!endpoint) {
      throw new Error("S3_ENDPOINT environment variable is not set");
    }

    if (!accessKeyId || !secretAccessKey) {
      throw new Error(
        "S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY environment variables are required"
      );
    }

    s3Client = new S3Client({
      endpoint,
      region,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
      // Required for MinIO compatibility
      forcePathStyle: true,
    });

    console.log(`[S3] Client initialized for endpoint: ${endpoint}`);
  }

  return s3Client;
}

/**
 * Get bucket configuration from environment
 */
export function getBucketConfig(): BucketConfig {
  return {
    userFiles: process.env.S3_BUCKET_USER_FILES || "user-files",
    sharedFiles: process.env.S3_BUCKET_SHARED_FILES || "shared-files",
    tempUploads: process.env.S3_BUCKET_TEMP_UPLOADS || "temp-uploads",
  };
}

/**
 * Path prefixes and their bucket mappings
 */
const PATH_BUCKET_MAP = {
  home: "userFiles",
  shared: "sharedFiles",
  projects: "sharedFiles",
  temp: "tempUploads",
} as const;

/**
 * Resolve a logical path to bucket and key
 * 
 * Examples:
 * - "home/john/documents/file.pdf" → { bucket: "user-files", key: "john/documents/file.pdf" }
 * - "shared/public/readme.md" → { bucket: "shared-files", key: "public/readme.md" }
 * - "projects/alpha/src/index.ts" → { bucket: "shared-files", key: "projects/alpha/src/index.ts" }
 */
export function resolvePath(path: string): ResolvedPath {
  // Normalize path: remove leading/trailing slashes
  const normalizedPath = path.replace(/^\/+|\/+$/g, "");
  const parts = normalizedPath.split("/");
  const buckets = getBucketConfig();

  // Handle empty path
  if (!normalizedPath || parts.length === 0) {
    return {
      bucket: buckets.sharedFiles,
      key: "",
      isHomePath: false,
      isSharedPath: true,
    };
  }

  const prefix = parts[0].toLowerCase();

  // Home directory: home/{username}/...
  if (prefix === "home") {
    // Remove "home" prefix, keep username and rest of path
    const key = parts.slice(1).join("/");
    return {
      bucket: buckets.userFiles,
      key,
      isHomePath: true,
      isSharedPath: false,
    };
  }

  // Temp uploads
  if (prefix === "temp") {
    const key = parts.slice(1).join("/");
    return {
      bucket: buckets.tempUploads,
      key,
      isHomePath: false,
      isSharedPath: false,
    };
  }

  // Shared and projects go to shared bucket
  // Keep the full path including "shared" or "projects" prefix
  return {
    bucket: buckets.sharedFiles,
    key: normalizedPath,
    isHomePath: false,
    isSharedPath: true,
  };
}

/**
 * Build a logical path from bucket and key
 */
export function buildLogicalPath(bucket: string, key: string): string {
  const buckets = getBucketConfig();

  if (bucket === buckets.userFiles) {
    return `home/${key}`;
  }

  if (bucket === buckets.tempUploads) {
    return `temp/${key}`;
  }

  // Shared bucket - return key as-is (already includes shared/ or projects/)
  return key;
}

/**
 * Validate a file name
 * Returns error message if invalid, null if valid
 */
export function validateFileName(name: string): string | null {
  // Check for empty name
  if (!name || name.trim().length === 0) {
    return "File name cannot be empty";
  }

  // Check for path traversal
  if (name.includes("..") || name.includes("/") || name.includes("\\")) {
    return "File name cannot contain path separators or '..'";
  }

  // Check for invalid characters
  const invalidChars = /[<>:"|?*\x00-\x1f]/;
  if (invalidChars.test(name)) {
    return "File name contains invalid characters";
  }

  // Check for reserved names (Windows)
  const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
  if (reserved.test(name.split(".")[0])) {
    return "File name is a reserved system name";
  }

  // Check length
  if (name.length > 255) {
    return "File name is too long (max 255 characters)";
  }

  return null;
}

/**
 * Get file extension from name
 */
export function getFileExtension(fileName: string): string {
  const lastDot = fileName.lastIndexOf(".");
  return lastDot > 0 ? fileName.slice(lastDot).toLowerCase() : "";
}

/**
 * Check if file type is allowed
 */
export function isAllowedFileType(fileName: string): boolean {
  const allowedTypes = process.env.ALLOWED_FILE_TYPES || "";
  
  // If no restriction, allow all
  if (!allowedTypes.trim()) {
    return true;
  }

  const extension = getFileExtension(fileName);
  if (!extension) {
    return false;
  }

  const allowed = allowedTypes
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  return allowed.includes(extension);
}

/**
 * Get max file size in bytes
 */
export function getMaxFileSize(): number {
  const maxSizeMB = parseInt(process.env.MAX_FILE_SIZE_MB || "100", 10);
  return maxSizeMB * 1024 * 1024;
}

/**
 * Get presigned URL expiry in seconds
 */
export function getPresignedUrlExpiry(): number {
  return parseInt(process.env.PRESIGNED_URL_EXPIRY_SECONDS || "3600", 10);
}
