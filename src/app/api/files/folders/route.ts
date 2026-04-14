// ================================
// API Route: List Move Destinations
// ================================

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { listFiles } from "@/services/s3Service";
import { checkPermission } from "@/services/permissionService";
import type { ApiResponse } from "@/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const noStoreHeaders = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
};

interface FolderDestination {
  path: string;
  name: string;
  depth: number;
}

function getName(path: string): string {
  return path.split("/").filter(Boolean).pop() || path;
}

function isValidDestination(
  folderPath: string,
  sourcePath: string | null,
  sourceType: string | null
): boolean {
  if (!sourcePath) return true;

  const normalizedSource = sourcePath.replace(/^\/+|\/+$/g, "");
  const sourceParent = normalizedSource.split("/").slice(0, -1).join("/");

  if (folderPath === sourceParent) return false;
  if (folderPath === normalizedSource) return false;

  if (
    sourceType === "folder" &&
    folderPath.startsWith(`${normalizedSource}/`)
  ) {
    return false;
  }

  return true;
}

async function canWriteToPath(
  user: { email: string; username: string; roles: string[] },
  path: string
) {
  const result = await checkPermission({
    userId: user.email,
    username: user.username,
    roles: user.roles,
    path,
    requiredLevel: "EDITOR",
  });

  return result.allowed;
}

async function collectFolders(
  path: string,
  user: { email: string; username: string; roles: string[] },
  folders: FolderDestination[],
  depth = 0,
  maxDepth = 8
) {
  if (await canWriteToPath(user, path)) {
    folders.push({
      path,
      name: path === "home" ? "home" : getName(path),
      depth,
    });
  }

  if (depth >= maxDepth) return;

  const listing = await listFiles(path, { maxItems: 1000 });
  const childFolders = listing.items.filter((item) => item.type === "folder");

  for (const folder of childFolders) {
    await collectFolders(folder.key, user, folders, depth + 1, maxDepth);
  }
}

export async function GET(request: NextRequest) {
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

    const sourcePath = request.nextUrl.searchParams.get("sourcePath");
    const sourceType = request.nextUrl.searchParams.get("sourceType");
    const folders: FolderDestination[] = [];
    await collectFolders("home", user, folders);

    const uniqueFolders = Array.from(
      new Map(folders.map((folder) => [folder.path, folder])).values()
    )
      .filter((folder) => isValidDestination(folder.path, sourcePath, sourceType))
      .sort((a, b) => a.path.localeCompare(b.path));

    return NextResponse.json<ApiResponse<{ folders: FolderDestination[] }>>(
      {
        success: true,
        data: { folders: uniqueFolders },
      },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("[API] List folders error:", error);
    return NextResponse.json<ApiResponse>(
      {
        success: false,
        error: "Failed to list folders",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
