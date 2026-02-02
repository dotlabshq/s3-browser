// ================================
// API Route: Rename File/Folder
// ================================

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { validateFileName, resolvePath } from "@/lib/s3-client";
import { renameObject, getObjectMetadata } from "@/services/s3Service";
import { checkPermission } from "@/services/permissionService";
import { audit } from "@/services/auditService";
import { invalidatePathListingCache } from "@/services/cacheService";
import type { ApiResponse } from "@/types";

// Request validation schema
const renameSchema = z.object({
  sourcePath: z.string().min(1, "Source path is required"),
  newName: z.string().min(1, "New name is required"),
});

export async function POST(request: NextRequest) {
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
    const validation = renameSchema.safeParse(body);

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

    const { sourcePath, newName } = validation.data;

    // Validate new name
    const nameError = validateFileName(newName);
    if (nameError) {
      return NextResponse.json<ApiResponse>(
        { success: false, error: nameError },
        { status: 400 }
      );
    }

    // Check permission on source (need EDITOR or higher)
    const sourcePermission = await checkPermission({
      userId: user.email,
      username: user.username,
      roles: user.roles,
      path: sourcePath,
      requiredLevel: "EDITOR",
    });

    if (!sourcePermission.allowed) {
      await audit.error(
        user.id,
        user.username,
        "RENAME",
        sourcePath,
        "Access denied"
      );

      return NextResponse.json<ApiResponse>(
        {
          success: false,
          error: "Access denied",
          message: sourcePermission.denyReason,
        },
        { status: 403 }
      );
    }

    // Check if source exists
    const metadata = await getObjectMetadata(sourcePath);
    if (!metadata.exists) {
      return NextResponse.json<ApiResponse>(
        { success: false, error: "Source file not found" },
        { status: 404 }
      );
    }

    // Perform rename
    const newPath = await renameObject(sourcePath, newName);

    // Invalidate listing cache
    const { bucket, key } = resolvePath(sourcePath);
    const parentKey = key.split("/").slice(0, -1).join("/");
    await invalidatePathListingCache(bucket, parentKey);

    // Log audit
    await audit.rename(user.id, user.username, sourcePath, newPath);

    return NextResponse.json<ApiResponse<{ oldPath: string; newPath: string }>>({
      success: true,
      data: { oldPath: sourcePath, newPath },
      message: "Renamed successfully",
    });
  } catch (error) {
    console.error("[API] Rename error:", error);
    return NextResponse.json<ApiResponse>(
      {
        success: false,
        error: "Failed to rename",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
