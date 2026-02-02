// ================================
// API Route: Delete File/Folder
// ================================

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { resolvePath } from "@/lib/s3-client";
import {
  deleteObject,
  deleteFolder,
  getObjectMetadata,
  listObjects,
} from "@/services/s3Service";
import { checkPermission } from "@/services/permissionService";
import { audit } from "@/services/auditService";
import { invalidatePathListingCache } from "@/services/cacheService";
import type { ApiResponse } from "@/types";

// Request validation schema
const deleteSchema = z.object({
  path: z.string().min(1, "Path is required"),
  recursive: z.boolean().optional().default(false),
});

export async function DELETE(request: NextRequest) {
  try {
    // Authenticate user
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json<ApiResponse>(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const user = session.user as {
      id: string;
      email: string;
      username: string;
      roles: string[];
    };

    // Parse and validate request body
    const body = await request.json();
    const validation = deleteSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          error: "Invalid request",
          message: validation.error.issues[0].message,
        },
        { status: 400 }
      );
    }

    const { path, recursive } = validation.data;

    // Check permission (need OWNER for delete)
    const permissionResult = await checkPermission({
      userId: user.email,
      username: user.username,
      roles: user.roles,
      path,
      requiredLevel: "OWNER",
    });

    if (!permissionResult.allowed) {
      await audit.error(
        user.id,
        user.username,
        "DELETE",
        path,
        "Access denied"
      );

      return NextResponse.json<ApiResponse>(
        {
          success: false,
          error: "Access denied",
          message: permissionResult.denyReason,
        },
        { status: 403 }
      );
    }

    // Check if it's a folder (has contents or ends with /)
    const isFolder = path.endsWith("/");
    let hasContents = false;

    if (!isFolder) {
      // Check if this is a folder by listing its contents
      const contents = await listObjects(path, { maxKeys: 1 });
      hasContents = contents.objects.length > 0 || contents.prefixes.length > 0;
    }

    if (isFolder || hasContents) {
      // It's a folder
      if (!recursive) {
        // Check if folder is empty
        const contents = await listObjects(path, { maxKeys: 1 });
        if (contents.objects.length > 0 || contents.prefixes.length > 0) {
          return NextResponse.json<ApiResponse>(
            {
              success: false,
              error: "Folder is not empty. Use recursive=true to delete all contents.",
            },
            { status: 400 }
          );
        }
      }

      // Delete folder and contents
      const result = await deleteFolder(path);

      // Invalidate listing cache
      const { bucket, key } = resolvePath(path);
      const parentKey = key.split("/").slice(0, -1).join("/");
      await invalidatePathListingCache(bucket, parentKey);

      // Log audit
      await audit.delete(user.id, user.username, path);

      return NextResponse.json<ApiResponse<{ deleted: string[]; errors: Array<{ key: string; error: string }> }>>({
        success: true,
        data: {
          deleted: result.deleted,
          errors: result.errors,
        },
        message: `Deleted ${result.deleted.length} items`,
      });
    } else {
      // It's a file
      const metadata = await getObjectMetadata(path);
      if (!metadata.exists) {
        return NextResponse.json<ApiResponse>(
          { success: false, error: "File not found" },
          { status: 404 }
        );
      }

      // Delete file
      await deleteObject(path);

      // Invalidate listing cache
      const { bucket, key } = resolvePath(path);
      const parentKey = key.split("/").slice(0, -1).join("/");
      await invalidatePathListingCache(bucket, parentKey);

      // Log audit
      await audit.delete(user.id, user.username, path);

      return NextResponse.json<ApiResponse<{ deleted: string[] }>>({
        success: true,
        data: { deleted: [path] },
        message: "File deleted successfully",
      });
    }
  } catch (error) {
    console.error("[API] Delete error:", error);
    return NextResponse.json<ApiResponse>(
      {
        success: false,
        error: "Failed to delete",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
