// ================================
// S3/MinIO Specific Types
// ================================

import type {
  _Object,
  CommonPrefix,
  ListObjectsV2CommandInput,
  PutObjectCommandInput,
  GetObjectCommandInput,
  DeleteObjectCommandInput,
  CopyObjectCommandInput,
  HeadObjectCommandOutput,
} from "@aws-sdk/client-s3";

/**
 * Re-export AWS SDK types for convenience
 */
export type {
  _Object as S3Object,
  CommonPrefix as S3CommonPrefix,
  ListObjectsV2CommandInput,
  PutObjectCommandInput,
  GetObjectCommandInput,
  DeleteObjectCommandInput,
  CopyObjectCommandInput,
  HeadObjectCommandOutput,
};

/**
 * S3 object metadata stored with each file
 */
export interface S3ObjectMetadata {
  /** Original uploader's user ID */
  "x-amz-meta-owner-id"?: string;
  /** Original uploader's username */
  "x-amz-meta-owner-username"?: string;
  /** Upload timestamp */
  "x-amz-meta-created-at"?: string;
  /** Original file name (if different from key) */
  "x-amz-meta-original-name"?: string;
  /** Content hash for integrity */
  "x-amz-meta-content-hash"?: string;
  /** Custom tags */
  "x-amz-meta-tags"?: string;
}

/**
 * S3 client configuration
 */
export interface S3ClientConfig {
  endpoint: string;
  region: string;
  credentials: {
    accessKeyId: string;
    secretAccessKey: string;
  };
  forcePathStyle: boolean;
}

/**
 * List objects result from S3
 */
export interface S3ListResult {
  /** File objects */
  objects: _Object[];
  /** Folder prefixes */
  prefixes: CommonPrefix[];
  /** Token for next page */
  continuationToken?: string;
  /** Whether there are more results */
  isTruncated: boolean;
}

/**
 * Presigned URL options
 */
export interface PresignedUrlOptions {
  /** URL expiry in seconds */
  expiresIn: number;
  /** Content type for upload */
  contentType?: string;
  /** Content disposition for download */
  contentDisposition?: string;
  /** Custom metadata to include */
  metadata?: S3ObjectMetadata;
}

/**
 * Multi-part upload configuration
 */
export interface MultipartUploadConfig {
  /** Minimum part size (default: 5MB) */
  partSize: number;
  /** Maximum concurrent uploads */
  concurrency: number;
  /** Upload ID from S3 */
  uploadId?: string;
}

/**
 * Multi-part upload part
 */
export interface UploadPart {
  /** Part number (1-indexed) */
  partNumber: number;
  /** ETag of uploaded part */
  etag: string;
  /** Part size in bytes */
  size: number;
}

/**
 * Copy operation options
 */
export interface CopyOptions {
  /** Source bucket */
  sourceBucket: string;
  /** Source key */
  sourceKey: string;
  /** Destination bucket */
  destinationBucket: string;
  /** Destination key */
  destinationKey: string;
  /** Preserve metadata from source */
  preserveMetadata?: boolean;
  /** Additional metadata to set */
  metadata?: S3ObjectMetadata;
}

/**
 * Delete operation result
 */
export interface DeleteResult {
  /** Successfully deleted keys */
  deleted: string[];
  /** Failed deletions with error messages */
  errors: Array<{
    key: string;
    error: string;
  }>;
}

/**
 * Bucket info
 */
export interface BucketInfo {
  /** Bucket name */
  name: string;
  /** Creation date */
  createdAt?: Date;
  /** Whether bucket exists */
  exists: boolean;
  /** Bucket region */
  region?: string;
}
