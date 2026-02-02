// ================================
// API Route: Sync Permissions
// ================================

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { syncPermissions, syncPermissionsFromString, getSyncStatus } from "@/services/syncService";
import type { PermissionSyncStatus } from "@/types/permissions.types";
import type { ApiResponse } from "@/types";

// API key for webhook authentication
const SYNC_API_KEY = process.env.PERMISSIONS_SYNC_API_KEY;

/**
 * Validate API key from request headers
 */
function validateApiKey(request: NextRequest): boolean {
  // Skip validation in development if no key is set
  if (!SYNC_API_KEY && process.env.NODE_ENV === "development") {
    return true;
  }

  const authHeader = request.headers.get("Authorization");
  if (!authHeader) {
    return false;
  }

  const [scheme, token] = authHeader.split(" ");
  if (scheme !== "Bearer" || token !== SYNC_API_KEY) {
    return false;
  }

  return true;
}

// Request validation schema
const syncFromYamlSchema = z.object({
  yaml: z.string().optional(),
});

/**
 * POST: Trigger permission sync
 * Can sync from file (default) or from provided YAML content
 */
export async function POST(request: NextRequest) {
  try {
    // Validate API key
    if (!validateApiKey(request)) {
      return NextResponse.json<ApiResponse>(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Parse request body (optional)
    let body: { yaml?: string } = {};
    try {
      body = await request.json();
    } catch {
      // Empty body is fine, will sync from file
    }

    const validation = syncFromYamlSchema.safeParse(body);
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

    let status: Awaited<ReturnType<typeof syncPermissions>>;

    if (validation.data.yaml) {
      // Sync from provided YAML content
      status = await syncPermissionsFromString(validation.data.yaml);
    } else {
      // Sync from file
      status = await syncPermissions();
    }

    if (!status.success) {
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          error: "Sync failed",
          message: status.error,
        },
        { status: 500 }
      );
    }

    return NextResponse.json<ApiResponse<typeof status>>({
      success: true,
      data: status,
      message: `Synced ${status.rolesCount} roles and ${status.usersCount} user overrides`,
    });
  } catch (error) {
    console.error("[API] Sync permissions error:", error);
    return NextResponse.json<ApiResponse>(
      {
        success: false,
        error: "Failed to sync permissions",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

/**
 * GET: Get sync status
 */
export async function GET(request: NextRequest) {
  try {
    // Validate API key
    if (!validateApiKey(request)) {
      return NextResponse.json<ApiResponse>(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const status = await getSyncStatus();

    if (!status) {
      return NextResponse.json<ApiResponse>(
        {
          success: false,
          error: "No sync status available",
          message: "Permissions have not been synced yet",
        },
        { status: 404 }
      );
    }

    return NextResponse.json<ApiResponse<typeof status>>({
      success: true,
      data: status,
    });
  } catch (error) {
    console.error("[API] Get sync status error:", error);
    return NextResponse.json<ApiResponse>(
      {
        success: false,
        error: "Failed to get sync status",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
