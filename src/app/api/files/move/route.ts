// ================================
// API Route: Move File/Folder
// ================================

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { resolvePath } from "@/lib/s3-client";
import { moveObject } from "@/services/s3Service";
import { checkPermission } from "@/services/permissionService";
import { audit } from "@/services/auditService";
import { invalidatePathListingCache } from "@/services/cacheService";
import type { ApiResponse } from "@/types";

const moveSchema = z.object({
  sourcePath: z.string().min(1, "Source path is required"),
  destinationPath: z.string().min(1, "Destination path is required"),
  sourceType: z.enum(["file", "folder"]).default("file"),
});

function getParentKey(path: string): { bucket: string; key: string } {
  const { bucket, key } = resolvePath(path);
  return {
    bucket,
    key: key.split("/").slice(0, -1).join("/"),
  };
}

export async function POST(request: NextRequest) {
  try {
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

    const body = await request.json();
    const validation = moveSchema.safeParse(body);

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

    const { sourcePath, destinationPath, sourceType } = validation.data;
    const normalizedDestination = destinationPath.replace(/^\/+|\/+$/g, "");

    if (!normalizedDestination) {
      return NextResponse.json<ApiResponse>(
        { success: false, error: "Destination path is required" },
        { status: 400 }
      );
    }

    const sourcePermission = await checkPermission({
      userId: user.email,
      username: user.username,
      roles: user.roles,
      path: sourcePath,
      requiredLevel: "EDITOR",
    });

    if (!sourcePermission.allowed) {
      await audit.error(user.id, user.username, "MOVE", sourcePath, "Access denied");
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          error: "Access denied",
          message: sourcePermission.denyReason,
        },
        { status: 403 }
      );
    }

    const destinationPermission = await checkPermission({
      userId: user.email,
      username: user.username,
      roles: user.roles,
      path: normalizedDestination,
      requiredLevel: "EDITOR",
    });

    if (!destinationPermission.allowed) {
      await audit.error(
        user.id,
        user.username,
        "MOVE",
        normalizedDestination,
        "Access denied"
      );
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          error: "Access denied",
          message: destinationPermission.denyReason,
        },
        { status: 403 }
      );
    }

    const newPath = await moveObject(sourcePath, normalizedDestination, sourceType);

    const sourceParent = getParentKey(sourcePath);
    await invalidatePathListingCache(sourceParent.bucket, sourceParent.key);

    const destination = resolvePath(normalizedDestination);
    await invalidatePathListingCache(destination.bucket, destination.key);

    await audit.move(user.id, user.username, sourcePath, newPath);

    return NextResponse.json<ApiResponse<{ oldPath: string; newPath: string }>>({
      success: true,
      data: { oldPath: sourcePath, newPath },
      message: "Moved successfully",
    });
  } catch (error) {
    console.error("[API] Move error:", error);
    return NextResponse.json<ApiResponse>(
      {
        success: false,
        error: "Failed to move",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
