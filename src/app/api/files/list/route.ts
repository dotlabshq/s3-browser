// ================================
// API Route: List Files
// ================================

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { listFiles, pathExists } from "@/services/s3Service";
import { checkPermission, getPermissionLevel } from "@/services/permissionService";
import { audit } from "@/services/auditService";
import type { ApiResponse, PaginatedResponse, FileItem } from "@/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const noStoreHeaders = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
};

export async function GET(request: NextRequest) {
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

    // Get path from query params
    const searchParams = request.nextUrl.searchParams;
    const path = searchParams.get("path") || "";
    const continuationToken = searchParams.get("continuationToken") || undefined;
    const maxItems = parseInt(searchParams.get("maxItems") || "100", 10);

    // Check permission
    const permissionResult = await checkPermission({
      userId: user.email,
      username: user.username,
      roles: user.roles,
      path,
      requiredLevel: "VIEWER",
    });

    if (!permissionResult.allowed) {
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          error: "Access denied",
          message: permissionResult.denyReason,
        },
        { status: 403 }
      );
    }

    if (path && !(await pathExists(path))) {
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          error: "Folder not found",
          message: "This folder does not exist or has been moved.",
        },
        { status: 404, headers: noStoreHeaders }
      );
    }

    // List files
    const result = await listFiles(path, { maxItems, continuationToken });

    // Enrich items with permission levels
    const enrichedItems = await Promise.all(
      result.items.map(async (item) => {
        const level = await getPermissionLevel(
          user.email,
          user.username,
          user.roles,
          item.key
        );
        return { ...item, permissionLevel: level || undefined };
      })
    );

    // Log audit
    await audit.list(user.id, user.username, path);

    return NextResponse.json<ApiResponse<PaginatedResponse<FileItem>>>(
      {
        success: true,
        data: {
          items: enrichedItems,
          nextContinuationToken: result.nextContinuationToken,
          hasMore: result.hasMore,
        },
      },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("[API] List files error:", error);
    return NextResponse.json<ApiResponse>(
      {
        success: false,
        error: "Failed to list files",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
