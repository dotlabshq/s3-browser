// ================================
// S3 Service - Low-level S3 Operations
// ================================

import {
  ListObjectsV2Command,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  CopyObjectCommand,
  HeadObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
  ListObjectVersionsCommand,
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

function sanitizeMetadataValue(value: string): string {
  if (/^[\x20-\x7E]*$/.test(value)) {
    return value;
  }

  return `utf8-base64url:${Buffer.from(value, "utf8").toString("base64url")}`;
}

function sanitizeMetadata(
  metadata?: Record<string, string>
): Record<string, string> | undefined {
  if (!metadata) return undefined;

  return Object.fromEntries(
    Object.entries(metadata).map(([key, value]) => [
      key,
      sanitizeMetadataValue(String(value)),
    ])
  );
}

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

    if (!(await pathExists(logicalPath))) continue;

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
 * Check whether a logical file/folder path exists in S3.
 */
export async function pathExists(path: string): Promise<boolean> {
  const client = getS3Client();
  const { bucket, key } = resolvePath(path);

  if (!key) {
    return true;
  }

  const possibleKeys = [key.replace(/\/+$/, ""), `${key.replace(/\/+$/, "")}/`];

  for (const possibleKey of possibleKeys) {
    try {
      await client.send(
        new HeadObjectCommand({
          Bucket: bucket,
          Key: possibleKey,
        })
      );
      return true;
    } catch (error: unknown) {
      const err = error as { name?: string };
      if (err.name !== "NotFound" && err.name !== "NoSuchKey") {
        throw error;
      }
    }
  }

  const response = await client.send(
    new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: `${key.replace(/\/+$/, "")}/`,
      MaxKeys: 1,
    })
  );

  return Boolean(response.Contents?.length || response.CommonPrefixes?.length);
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
    Metadata: sanitizeMetadata(options.metadata as Record<string, string>),
  });

  const url = await getSignedUrl(client, command, {
    expiresIn: options.expiresIn || getPresignedUrlExpiry(),
  });

  return url;
}

/**
 * Upload an object directly from the application server.
 */
export async function uploadObject(
  path: string,
  options: {
    body: Uint8Array;
    contentType: string;
    metadata?: Record<string, string>;
  }
): Promise<void> {
  const client = getS3Client();
  const { bucket, key } = resolvePath(path);

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: options.body,
    ContentType: options.contentType,
    Metadata: sanitizeMetadata(options.metadata),
  });

  await client.send(command);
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
  const { bucket, key } = resolvePath(path);
  await deleteObjectCompletely(bucket, key);
}

/**
 * Delete a folder and all its contents
 */
export async function deleteFolder(path: string): Promise<DeleteResult> {
  const client = getS3Client();
  const { bucket, key } = resolvePath(path);
  const prefix = key.endsWith("/") ? key : `${key}/`;

  const deleted: string[] = [];
  const errors: Array<{ key: string; error: string }> = [];

  // List all objects in the folder
  let continuationToken: string | undefined;

  do {
    const listCommand = new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: prefix,
      ContinuationToken: continuationToken,
    });

    const listResponse = await client.send(listCommand);
    continuationToken = listResponse.NextContinuationToken;

    for (const object of listResponse.Contents || []) {
      if (!object.Key) continue;

      try {
        await deleteObjectCompletely(bucket, object.Key);
        deleted.push(buildLogicalPath(bucket, object.Key));
      } catch (error) {
        errors.push({
          key: buildLogicalPath(bucket, object.Key),
          error: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }
  } while (continuationToken);

  for (const markerKey of [key.replace(/\/+$/, ""), prefix]) {
    try {
      await deleteObjectCompletely(bucket, markerKey);
      const logicalPath = buildLogicalPath(bucket, markerKey);
      if (!deleted.includes(logicalPath)) {
        deleted.push(logicalPath);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      if (!message.includes("NotFound") && !message.includes("NoSuchKey")) {
        errors.push({
          key: buildLogicalPath(bucket, markerKey),
          error: message,
        });
      }
    }
  }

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
    Metadata: sanitizeMetadata(options.metadata as Record<string, string>),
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

function getBaseName(key: string): string {
  return key.replace(/\/+$/, "").split("/").pop() || key;
}

function joinS3Key(...parts: string[]): string {
  return parts
    .map((part) => part.replace(/^\/+|\/+$/g, ""))
    .filter(Boolean)
    .join("/");
}

async function deleteObjectCompletely(bucket: string, key: string): Promise<void> {
  const client = getS3Client();
  let keyMarker: string | undefined;
  let versionIdMarker: string | undefined;
  let deletedAnyVersion = false;

  do {
    const response = await client.send(
      new ListObjectVersionsCommand({
        Bucket: bucket,
        Prefix: key,
        KeyMarker: keyMarker,
        VersionIdMarker: versionIdMarker,
      })
    );

    const versions = [
      ...(response.Versions || []),
      ...(response.DeleteMarkers || []),
    ].filter((version) => version.Key === key && version.VersionId);

    for (const version of versions) {
      await client.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
          VersionId: version.VersionId,
        })
      );
      deletedAnyVersion = true;
    }

    keyMarker = response.NextKeyMarker;
    versionIdMarker = response.NextVersionIdMarker;
  } while (keyMarker);

  if (!deletedAnyVersion) {
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: key,
      })
    );
  }
}

/**
 * Move a file or folder into another folder (copy + delete).
 */
export async function moveObject(
  sourcePath: string,
  destinationFolderPath: string,
  sourceType: "file" | "folder" = "file"
): Promise<string> {
  const { bucket: sourceBucket, key: sourceKey } = resolvePath(sourcePath);
  const { bucket: destinationBucket, key: destinationFolderKey } =
    resolvePath(destinationFolderPath);
  const sourceName = getBaseName(sourceKey);
  const destinationKey = joinS3Key(destinationFolderKey, sourceName);

  if (!sourceKey || !sourceName) {
    throw new Error("Source path is invalid");
  }

  if (sourceBucket === destinationBucket && sourceKey === destinationKey) {
    throw new Error("Source and destination are the same");
  }

  if (
    sourceType === "folder" &&
    sourceBucket === destinationBucket &&
    destinationKey.startsWith(`${sourceKey.replace(/\/+$/, "")}/`)
  ) {
    throw new Error("A folder cannot be moved inside itself");
  }

  if (sourceType === "file") {
    await copyObject({
      sourceBucket,
      sourceKey,
      destinationBucket,
      destinationKey,
      preserveMetadata: true,
    });
    await deleteObjectCompletely(sourceBucket, sourceKey);
    return buildLogicalPath(destinationBucket, destinationKey);
  }

  const client = getS3Client();
  const sourcePrefix = `${sourceKey.replace(/\/+$/, "")}/`;
  let continuationToken: string | undefined;
  const copiedKeys: string[] = [];

  do {
    const listCommand = new ListObjectsV2Command({
      Bucket: sourceBucket,
      Prefix: sourcePrefix,
      ContinuationToken: continuationToken,
    });
    const response = await client.send(listCommand);
    const objects = response.Contents || [];

    for (const object of objects) {
      if (!object.Key) continue;

      const relativeKey = object.Key.slice(sourcePrefix.length);
      const targetKey = relativeKey
        ? joinS3Key(destinationKey, relativeKey)
        : `${destinationKey}/`;

      await copyObject({
        sourceBucket,
        sourceKey: object.Key,
        destinationBucket,
        destinationKey: targetKey,
        preserveMetadata: true,
      });
      copiedKeys.push(object.Key);
    }

    continuationToken = response.NextContinuationToken;
  } while (continuationToken);

  if (copiedKeys.length === 0) {
    await createFolder(buildLogicalPath(destinationBucket, destinationKey));
  } else {
    for (const key of copiedKeys) {
      await deleteObjectCompletely(sourceBucket, key);
    }
  }

  // S3-compatible stores may keep either marker form for empty folders.
  for (const markerKey of [sourceKey.replace(/\/+$/, ""), sourcePrefix]) {
    await deleteObjectCompletely(sourceBucket, markerKey);
  }

  return buildLogicalPath(destinationBucket, destinationKey);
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
