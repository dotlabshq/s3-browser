// ================================
// API Route: Server-side Upload
// ================================

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  getMaxFileSize,
  isAllowedFileType,
  validateFileName,
} from "@/lib/s3-client";
import { uploadObject } from "@/services/s3Service";
import { checkPermission } from "@/services/permissionService";
import { audit } from "@/services/auditService";
import type { ApiResponse } from "@/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function buildFinalPath(path: string, fileName: string) {
  const normalizedPath = path.replace(/\/+$/, "");
  return normalizedPath ? `${normalizedPath}/${fileName}` : fileName;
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

    const formData = await request.formData();
    const file = formData.get("file");
    const fileName = String(formData.get("fileName") || "").trim();
    const path = String(formData.get("path") || "").trim();

    if (!(file instanceof File)) {
      return NextResponse.json<ApiResponse>(
        { success: false, error: "File is required" },
        { status: 400 }
      );
    }

    if (!fileName) {
      return NextResponse.json<ApiResponse>(
        { success: false, error: "File name is required" },
        { status: 400 }
      );
    }

    const fileNameError = validateFileName(fileName);
    if (fileNameError) {
      return NextResponse.json<ApiResponse>(
        { success: false, error: fileNameError },
        { status: 400 }
      );
    }

    if (!isAllowedFileType(fileName)) {
      return NextResponse.json<ApiResponse>(
        { success: false, error: "File type not allowed" },
        { status: 400 }
      );
    }

    const maxSize = getMaxFileSize();
    if (file.size > maxSize) {
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          error: `File size exceeds maximum allowed (${Math.round(maxSize / 1024 / 1024)}MB)`,
        },
        { status: 400 }
      );
    }

    const finalPath = buildFinalPath(path, fileName);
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

    const body = new Uint8Array(await file.arrayBuffer());
    await uploadObject(finalPath, {
      body,
      contentType: file.type || "application/octet-stream",
      metadata: {
        "owner-id": user.id,
        "owner-username": user.username,
        "created-at": new Date().toISOString(),
        "original-name": file.name,
      },
    });

    await audit.upload(user.id, user.username, finalPath);

    return NextResponse.json<ApiResponse<{ path: string }>>({
      success: true,
      data: { path: finalPath },
      message: "File uploaded successfully",
    });
  } catch (error) {
    console.error("[API] Upload error:", error);
    return NextResponse.json<ApiResponse>(
      {
        success: false,
        error: "Failed to upload file",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
