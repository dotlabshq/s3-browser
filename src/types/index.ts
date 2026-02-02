// ================================
// Core Types - S3-Browser File Management System
// ================================

/**
 * Permission levels for file/folder access
 * OWNER: Full control (read, write, delete)
 * EDITOR: Read and write access
 * VIEWER: Read-only access
 */
export type PermissionLevel = "OWNER" | "EDITOR" | "VIEWER";

/**
 * File system item types
 */
export type FileItemType = "file" | "folder";

/**
 * Represents a file or folder in the system
 */
export interface FileItem {
  /** Unique key/path in S3 */
  key: string;
  /** Display name (last part of the path) */
  name: string;
  /** Whether this is a file or folder */
  type: FileItemType;
  /** File size in bytes (0 for folders) */
  size: number;
  /** Last modified timestamp */
  lastModified: Date;
  /** MIME type (for files only) */
  mimeType?: string;
  /** ETag/hash for integrity checking */
  etag?: string;
  /** Owner's username */
  owner?: string;
  /** User's permission level on this item */
  permissionLevel?: PermissionLevel;
}

/**
 * User information from authentication
 */
export interface User {
  /** Unique user identifier */
  id: string;
  /** User's email address */
  email: string;
  /** Display name */
  name?: string;
  /** Username (used for home directory) */
  username: string;
  /** User's roles from OIDC provider */
  roles: string[];
  /** User's avatar URL */
  image?: string;
}

/**
 * Extended session with user info
 */
export interface ExtendedSession {
  user: User;
  accessToken?: string;
  expiresAt?: number;
}

/**
 * File operation types for audit logging
 */
export type FileOperation =
  | "LIST"
  | "UPLOAD"
  | "DOWNLOAD"
  | "CREATE_FOLDER"
  | "RENAME"
  | "DELETE"
  | "COPY"
  | "MOVE";

/**
 * Audit log entry
 */
export interface AuditLogEntry {
  /** Unique log entry ID */
  id: string;
  /** Timestamp of the operation */
  timestamp: Date;
  /** User who performed the operation */
  userId: string;
  /** Username for display */
  username: string;
  /** Type of operation */
  operation: FileOperation;
  /** Target path */
  path: string;
  /** Destination path (for move/copy/rename) */
  destinationPath?: string;
  /** Whether the operation succeeded */
  success: boolean;
  /** Error message if operation failed */
  errorMessage?: string;
  /** Additional metadata */
  metadata?: Record<string, unknown>;
}

/**
 * API response wrapper
 */
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

/**
 * Paginated list response
 */
export interface PaginatedResponse<T> {
  items: T[];
  nextContinuationToken?: string;
  hasMore: boolean;
  totalCount?: number;
}

/**
 * File listing request parameters
 */
export interface ListFilesParams {
  /** Path prefix to list */
  path: string;
  /** Continuation token for pagination */
  continuationToken?: string;
  /** Maximum number of items to return */
  maxItems?: number;
  /** Include deleted files (if versioning enabled) */
  includeDeleted?: boolean;
}

/**
 * Upload URL request
 */
export interface UploadUrlRequest {
  /** Target path for the file */
  path: string;
  /** File name */
  fileName: string;
  /** Content type of the file */
  contentType: string;
  /** File size in bytes */
  fileSize: number;
}

/**
 * Upload URL response
 */
export interface UploadUrlResponse {
  /** Presigned URL for upload */
  uploadUrl: string;
  /** Final path where file will be stored */
  finalPath: string;
  /** URL expiry time */
  expiresAt: Date;
  /** Required headers for upload */
  headers?: Record<string, string>;
}

/**
 * Download URL response
 */
export interface DownloadUrlResponse {
  /** Presigned URL for download */
  downloadUrl: string;
  /** URL expiry time */
  expiresAt: Date;
  /** File name for Content-Disposition */
  fileName: string;
}

/**
 * Preview URL response
 */
export interface PreviewUrlResponse {
  /** Presigned URL for inline preview */
  previewUrl: string;
  /** URL expiry time in seconds */
  expiresIn: number;
  /** Content type of the file */
  contentType: string;
}

/**
 * Create folder request
 */
export interface CreateFolderRequest {
  /** Parent path */
  parentPath: string;
  /** New folder name */
  folderName: string;
}

/**
 * Rename request
 */
export interface RenameRequest {
  /** Current path */
  sourcePath: string;
  /** New name (just the name, not full path) */
  newName: string;
}

/**
 * Delete request
 */
export interface DeleteRequest {
  /** Path to delete */
  path: string;
  /** Whether to recursively delete folder contents */
  recursive?: boolean;
}

/**
 * Bucket configuration
 */
export interface BucketConfig {
  /** Bucket for user home directories */
  userFiles: string;
  /** Bucket for shared files */
  sharedFiles: string;
  /** Bucket for temporary uploads */
  tempUploads: string;
}

/**
 * Path resolution result
 */
export interface ResolvedPath {
  /** The S3 bucket to use */
  bucket: string;
  /** The key/prefix within the bucket */
  key: string;
  /** Whether this is a home directory path */
  isHomePath: boolean;
  /** Whether this is a shared path */
  isSharedPath: boolean;
}
