// ================================
// API Route: Preview URL
// ================================

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getPresignedDownloadUrl } from "@/services/s3Service";
import { checkPermission } from "@/services/permissionService";
import { audit } from "@/services/auditService";
import type { ApiResponse, PreviewUrlResponse } from "@/types";

// Request validation schema
const previewUrlSchema = z.object({
  path: z.string().min(1, "Path is required"),
});

// Previewable file extensions
const PREVIEWABLE_EXTENSIONS = [
  // Images
  ".jpg", ".jpeg", ".png", ".gif", ".svg", ".webp", ".bmp", ".ico",
  // PDF
  ".pdf",
];

/**
 * Check if file is previewable based on extension
 */
function isPreviewable(path: string): boolean {
  const lowerPath = path.toLowerCase();
  return PREVIEWABLE_EXTENSIONS.some((ext) => lowerPath.endsWith(ext));
}

/**
 * Get content disposition for preview (inline instead of attachment)
 */
function getContentDisposition(fileName: string): string {
  // Use inline for preview (display in browser)
  return `inline; filename="${encodeURIComponent(fileName)}"`;
}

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
    const validation = previewUrlSchema.safeParse(body);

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

    // Check if file is previewable
    if (!isPreviewable(path)) {
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          error: "File type not supported for preview",
          message: "Only images and PDF files can be previewed",
        },
        { status: 400 }
      );
    }

    // Check permission (VIEWER level is sufficient for preview)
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
        "Access denied for preview"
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

    // Generate presigned URL for preview
    // Using longer expiry for preview (15 minutes)
    const previewUrl = await getPresignedDownloadUrl(path, { expiresIn: 900 });

    // Log audit (as preview action)
    await audit.download(user.id, user.username, path);

    return NextResponse.json<ApiResponse<PreviewUrlResponse>>({
      success: true,
      data: {
        previewUrl,
        expiresIn: 900,
        contentType: getContentType(path),
      },
    });
  } catch (error) {
    console.error("[API] Preview URL error:", error);
    return NextResponse.json<ApiResponse>(
      {
        success: false,
        error: "Failed to generate preview URL",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

/**
 * Get content type based on file extension
 */
function getContentType(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase();
  
  const mimeTypes: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    gif: "image/gif",
    svg: "image/svg+xml",
    webp: "image/webp",
    bmp: "image/bmp",
    ico: "image/x-icon",
    pdf: "application/pdf",
  };
  
  return mimeTypes[ext || ""] || "application/octet-stream";
}
