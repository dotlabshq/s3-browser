// ================================
// S3 Service - Low-level S3 Operations
// ================================

import {
  ListObjectsV2Command,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  CopyObjectCommand,
  HeadObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  getS3Client,
  resolvePath,
  buildLogicalPath,
  getBucketConfig,
  getPresignedUrlExpiry,
} from "@/lib/s3-client";
import type { FileItem, PaginatedResponse } from "@/types";
import type {
  S3ListResult,
  S3ObjectMetadata,
  PresignedUrlOptions,
  CopyOptions,
  DeleteResult,
  BucketInfo,
} from "@/types/s3.types";

/**
 * List objects in a path
 */
export async function listObjects(
  path: string,
  options: {
    maxKeys?: number;
    continuationToken?: string;
    delimiter?: string;
  } = {}
): Promise<S3ListResult> {
  const client = getS3Client();
  const { bucket, key } = resolvePath(path);

  const command = new ListObjectsV2Command({
    Bucket: bucket,
    Prefix: key ? `${key}/` : "",
    Delimiter: options.delimiter ?? "/",
    MaxKeys: options.maxKeys ?? 1000,
    ContinuationToken: options.continuationToken,
  });

  const response = await client.send(command);

  return {
    objects: response.Contents || [],
    prefixes: response.CommonPrefixes || [],
    continuationToken: response.NextContinuationToken,
    isTruncated: response.IsTruncated || false,
  };
}

/**
 * List files and folders at a path
 * Returns FileItem objects suitable for UI display
 */
export async function listFiles(
  path: string,
  options: {
    maxItems?: number;
    continuationToken?: string;
  } = {}
): Promise<PaginatedResponse<FileItem>> {
  const result = await listObjects(path, {
    maxKeys: options.maxItems,
    continuationToken: options.continuationToken,
  });

  const { bucket, key } = resolvePath(path);
  const basePath = path.replace(/\/+$/, "");
  const items: FileItem[] = [];

  // Convert folders (CommonPrefixes)
  for (const prefix of result.prefixes) {
    if (!prefix.Prefix) continue;

    const folderKey = prefix.Prefix.replace(/\/$/, "");
    const name = folderKey.split("/").pop() || folderKey;
    const logicalPath = buildLogicalPath(bucket, folderKey);

    items.push({
      key: logicalPath,
      name,
      type: "folder",
      size: 0,
      lastModified: new Date(),
    });
  }

  // Convert files (Contents)
  for (const obj of result.objects) {
    if (!obj.Key) continue;

    // Skip the prefix itself (folder marker)
    const normalizedKey = key ? `${key}/` : "";
    if (obj.Key === normalizedKey) continue;

    const name = obj.Key.split("/").pop() || obj.Key;
    const logicalPath = buildLogicalPath(bucket, obj.Key);

    items.push({
      key: logicalPath,
      name,
      type: "file",
      size: obj.Size || 0,
      lastModified: obj.LastModified || new Date(),
      etag: obj.ETag?.replace(/"/g, ""),
    });
  }

  return {
    items,
    nextContinuationToken: result.continuationToken,
    hasMore: result.isTruncated,
  };
}

/**
 * Get object metadata
 */
export async function getObjectMetadata(
  path: string
): Promise<{ exists: boolean; metadata?: Record<string, string>; size?: number; contentType?: string }> {
  const client = getS3Client();
  const { bucket, key } = resolvePath(path);

  try {
    const command = new HeadObjectCommand({
      Bucket: bucket,
      Key: key,
    });

    const response = await client.send(command);

    return {
      exists: true,
      metadata: response.Metadata,
      size: response.ContentLength,
      contentType: response.ContentType,
    };
  } catch (error: unknown) {
    const err = error as { name?: string };
    if (err.name === "NotFound" || err.name === "NoSuchKey") {
      return { exists: false };
    }
    throw error;
  }
}

/**
 * Generate presigned URL for upload
 */
export async function getPresignedUploadUrl(
  path: string,
  options: PresignedUrlOptions & { contentType: string }
): Promise<string> {
  const client = getS3Client();
  const { bucket, key } = resolvePath(path);

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: options.contentType,
    Metadata: options.metadata as Record<string, string>,
  });

  const url = await getSignedUrl(client, command, {
    expiresIn: options.expiresIn || getPresignedUrlExpiry(),
  });

  return url;
}

/**
 * Generate presigned URL for download
 */
export async function getPresignedDownloadUrl(
  path: string,
  options: { expiresIn?: number; fileName?: string } = {}
): Promise<string> {
  const client = getS3Client();
  const { bucket, key } = resolvePath(path);

  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ResponseContentDisposition: options.fileName
      ? `attachment; filename="${options.fileName}"`
      : undefined,
  });

  const url = await getSignedUrl(client, command, {
    expiresIn: options.expiresIn || getPresignedUrlExpiry(),
  });

  return url;
}

/**
 * Create a folder (empty object with trailing slash)
 */
export async function createFolder(path: string): Promise<void> {
  const client = getS3Client();
  const { bucket, key } = resolvePath(path);

  // Ensure the key ends with a slash
  const folderKey = key.endsWith("/") ? key : `${key}/`;

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: folderKey,
    Body: "",
  });

  await client.send(command);
}

/**
 * Delete a single object
 */
export async function deleteObject(path: string): Promise<void> {
  const client = getS3Client();
  const { bucket, key } = resolvePath(path);

  const command = new DeleteObjectCommand({
    Bucket: bucket,
    Key: key,
  });

  await client.send(command);
}

/**
 * Delete a folder and all its contents
 */
export async function deleteFolder(path: string): Promise<DeleteResult> {
  const client = getS3Client();
  const { bucket, key } = resolvePath(path);

  const deleted: string[] = [];
  const errors: Array<{ key: string; error: string }> = [];

  // List all objects in the folder
  let continuationToken: string | undefined;

  do {
    const listCommand = new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: key.endsWith("/") ? key : `${key}/`,
      ContinuationToken: continuationToken,
    });

    const listResponse = await client.send(listCommand);
    continuationToken = listResponse.NextContinuationToken;

    if (listResponse.Contents && listResponse.Contents.length > 0) {
      const deleteCommand = new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: {
          Objects: listResponse.Contents.map((obj) => ({ Key: obj.Key })),
          Quiet: false,
        },
      });

      const deleteResponse = await client.send(deleteCommand);

      // Track deleted objects
      if (deleteResponse.Deleted) {
        for (const obj of deleteResponse.Deleted) {
          if (obj.Key) {
            deleted.push(buildLogicalPath(bucket, obj.Key));
          }
        }
      }

      // Track errors
      if (deleteResponse.Errors) {
        for (const err of deleteResponse.Errors) {
          if (err.Key) {
            errors.push({
              key: buildLogicalPath(bucket, err.Key),
              error: err.Message || "Unknown error",
            });
          }
        }
      }
    }
  } while (continuationToken);

  return { deleted, errors };
}

/**
 * Copy an object
 */
export async function copyObject(options: CopyOptions): Promise<void> {
  const client = getS3Client();

  const command = new CopyObjectCommand({
    Bucket: options.destinationBucket,
    Key: options.destinationKey,
    CopySource: encodeURIComponent(`${options.sourceBucket}/${options.sourceKey}`),
    MetadataDirective: options.preserveMetadata ? "COPY" : "REPLACE",
    Metadata: options.metadata as Record<string, string>,
  });

  await client.send(command);
}

/**
 * Rename a file or folder (copy + delete)
 */
export async function renameObject(
  sourcePath: string,
  newName: string
): Promise<string> {
  const { bucket: sourceBucket, key: sourceKey } = resolvePath(sourcePath);
  const parentPath = sourceKey.split("/").slice(0, -1).join("/");
  const destinationKey = parentPath ? `${parentPath}/${newName}` : newName;

  // Copy to new location
  await copyObject({
    sourceBucket,
    sourceKey,
    destinationBucket: sourceBucket,
    destinationKey,
    preserveMetadata: true,
  });

  // Delete original
  await deleteObject(sourcePath);

  return buildLogicalPath(sourceBucket, destinationKey);
}

/**
 * Check if a bucket exists
 */
export async function bucketExists(bucketName: string): Promise<boolean> {
  const client = getS3Client();

  try {
    const command = new HeadBucketCommand({ Bucket: bucketName });
    await client.send(command);
    return true;
  } catch {
    return false;
  }
}

/**
 * Create a bucket if it doesn't exist
 */
export async function ensureBucket(bucketName: string): Promise<BucketInfo> {
  const client = getS3Client();
  const exists = await bucketExists(bucketName);

  if (!exists) {
    const command = new CreateBucketCommand({ Bucket: bucketName });
    await client.send(command);
    console.log(`[S3] Created bucket: ${bucketName}`);
  }

  return {
    name: bucketName,
    exists: true,
  };
}

/**
 * Initialize all required buckets
 */
export async function initializeBuckets(): Promise<void> {
  const config = getBucketConfig();

  await Promise.all([
    ensureBucket(config.userFiles),
    ensureBucket(config.sharedFiles),
    ensureBucket(config.tempUploads),
  ]);

  console.log("[S3] All buckets initialized");
}
