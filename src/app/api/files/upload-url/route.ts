// ================================
// API Route: Upload URL
// ================================

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import {
  isAllowedFileType,
  getMaxFileSize,
  validateFileName,
} from "@/lib/s3-client";
import { getPresignedUploadUrl } from "@/services/s3Service";
import { checkPermission } from "@/services/permissionService";
import { audit } from "@/services/auditService";
import type { ApiResponse, UploadUrlResponse } from "@/types";

// Request validation schema
const uploadUrlSchema = z.object({
  path: z.string().min(1, "Path is required"),
  fileName: z.string().min(1, "File name is required"),
  contentType: z.string().min(1, "Content type is required"),
  fileSize: z.number().positive("File size must be positive"),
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
    const validation = uploadUrlSchema.safeParse(body);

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

    const { path, fileName, contentType, fileSize } = validation.data;

    // Validate file name
    const fileNameError = validateFileName(fileName);
    if (fileNameError) {
      return NextResponse.json<ApiResponse>(
        { success: false, error: fileNameError },
        { status: 400 }
      );
    }

    // Check file type
    if (!isAllowedFileType(fileName)) {
      return NextResponse.json<ApiResponse>(
        { success: false, error: "File type not allowed" },
        { status: 400 }
      );
    }

    // Check file size
    const maxSize = getMaxFileSize();
    if (fileSize > maxSize) {
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          error: `File size exceeds maximum allowed (${Math.round(maxSize / 1024 / 1024)}MB)`,
        },
        { status: 400 }
      );
    }

    // Build final path
    const finalPath = path.endsWith("/")
      ? `${path}${fileName}`
      : `${path}/${fileName}`;

    // Check permission (need EDITOR or higher)
    const permissionResult = await checkPermission({
      userId: user.email,
      username: user.username,
      roles: user.roles,
      path: finalPath,
      requiredLevel: "EDITOR",
    });

    if (!permissionResult.allowed) {
      await audit.error(
        user.id,
        user.username,
        "UPLOAD",
        finalPath,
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

    // Generate presigned URL
    const uploadUrl = await getPresignedUploadUrl(finalPath, {
      contentType,
      expiresIn: 3600,
      metadata: {
        "x-amz-meta-owner-id": user.id,
        "x-amz-meta-owner-username": user.username,
        "x-amz-meta-created-at": new Date().toISOString(),
        "x-amz-meta-original-name": fileName,
      },
    });

    const expiresAt = new Date(Date.now() + 3600 * 1000);

    // Log audit (success will be confirmed when file is actually uploaded)
    await audit.upload(user.id, user.username, finalPath);

    return NextResponse.json<ApiResponse<UploadUrlResponse>>({
      success: true,
      data: {
        uploadUrl,
        finalPath,
        expiresAt,
      },
    });
  } catch (error) {
    console.error("[API] Upload URL error:", error);
    return NextResponse.json<ApiResponse>(
      {
        success: false,
        error: "Failed to generate upload URL",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
