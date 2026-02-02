// ================================
// API Route: Download URL
// ================================

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getPresignedDownloadUrl, getObjectMetadata } from "@/services/s3Service";
import { checkPermission } from "@/services/permissionService";
import { audit } from "@/services/auditService";
import type { ApiResponse, DownloadUrlResponse } from "@/types";

// Request validation schema
const downloadUrlSchema = z.object({
  path: z.string().min(1, "Path is required"),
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
    const validation = downloadUrlSchema.safeParse(body);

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

    const { path } = validation.data;

    // Check permission (need VIEWER or higher)
    const permissionResult = await checkPermission({
      userId: user.email,
      username: user.username,
      roles: user.roles,
      path,
      requiredLevel: "VIEWER",
    });

    if (!permissionResult.allowed) {
      await audit.error(
        user.id,
        user.username,
        "DOWNLOAD",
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

    // Check if file exists
    const metadata = await getObjectMetadata(path);
    if (!metadata.exists) {
      return NextResponse.json<ApiResponse>(
        { success: false, error: "File not found" },
        { status: 404 }
      );
    }

    // Extract file name from path
    const fileName = path.split("/").pop() || "download";

    // Generate presigned URL
    const downloadUrl = await getPresignedDownloadUrl(path, {
      fileName,
      expiresIn: 3600,
    });

    const expiresAt = new Date(Date.now() + 3600 * 1000);

    // Log audit
    await audit.download(user.id, user.username, path);

    return NextResponse.json<ApiResponse<DownloadUrlResponse>>({
      success: true,
      data: {
        downloadUrl,
        expiresAt,
        fileName,
      },
    });
  } catch (error) {
    console.error("[API] Download URL error:", error);
    return NextResponse.json<ApiResponse>(
      {
        success: false,
        error: "Failed to generate download URL",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
