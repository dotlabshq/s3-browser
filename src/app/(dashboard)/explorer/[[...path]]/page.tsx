// ================================
// File Explorer Page
// ================================

import { FileExplorer } from "@/components/explorer/FileExplorer";
import { auth } from "@/lib/auth";

interface ExplorerPageProps {
  params: Promise<{
    path?: string[];
  }>;
}

export default async function ExplorerPage({ params }: ExplorerPageProps) {
  const session = await auth();
  const user = session?.user as { username: string } | undefined;
  
  // Await params before accessing
  const resolvedParams = await params;

  // Build path from URL segments
  const pathSegments = resolvedParams.path || [];
  const currentPath = pathSegments.length > 0 ? pathSegments.join("/") : "";

  // If no path specified, default to user's home directory
  const defaultPath = user ? `home/${user.username}` : "";
  const explorerPath = currentPath || defaultPath;

  return (
    <div className="h-[calc(100dvh-5.5rem)] overflow-hidden rounded-md border bg-card shadow-sm sm:h-[calc(100dvh-7rem)]">
      <FileExplorer initialPath={explorerPath} />
    </div>
  );
}
