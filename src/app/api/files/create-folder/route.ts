// ================================
// API Route: Create Folder
// ================================

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { validateFileName } from "@/lib/s3-client";
import { createFolder } from "@/services/s3Service";
import { checkPermission } from "@/services/permissionService";
import { audit } from "@/services/auditService";
import { invalidatePathListingCache } from "@/services/cacheService";
import { resolvePath } from "@/lib/s3-client";
import type { ApiResponse } from "@/types";

// Request validation schema
const createFolderSchema = z.object({
  parentPath: z.string(),
  folderName: z.string().min(1, "Folder name is required"),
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
    const validation = createFolderSchema.safeParse(body);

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

    const { parentPath, folderName } = validation.data;

    // Validate folder name
    const folderNameError = validateFileName(folderName);
    if (folderNameError) {
      return NextResponse.json<ApiResponse>(
        { success: false, error: folderNameError },
        { status: 400 }
      );
    }

    // Build full path
    const fullPath = parentPath
      ? `${parentPath.replace(/\/+$/, "")}/${folderName}`
      : folderName;

    // Check permission (need EDITOR or higher)
    const permissionResult = await checkPermission({
      userId: user.email,
      username: user.username,
      roles: user.roles,
      path: fullPath,
      requiredLevel: "EDITOR",
    });

    if (!permissionResult.allowed) {
      await audit.error(
        user.id,
        user.username,
        "CREATE_FOLDER",
        fullPath,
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

    // Create folder
    await createFolder(fullPath);

    // Invalidate listing cache
    const { bucket, key } = resolvePath(parentPath);
    await invalidatePathListingCache(bucket, key);

    // Log audit
    await audit.createFolder(user.id, user.username, fullPath);

    return NextResponse.json<ApiResponse<{ path: string }>>({
      success: true,
      data: { path: fullPath },
      message: "Folder created successfully",
    });
  } catch (error) {
    console.error("[API] Create folder error:", error);
    return NextResponse.json<ApiResponse>(
      {
        success: false,
        error: "Failed to create folder",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
