// ================================
// File Explorer - Main Component
// ================================

"use client";

import { useState, useEffect, useCallback } from "react";
import { FolderPlus, RefreshCw, Upload, Folder } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Breadcrumb } from "./Breadcrumb";
import { FileList } from "./FileList";
import { UploadZone } from "./UploadZone";
import { FilePreview } from "./FilePreview";
import type { FileItem, PaginatedResponse, ApiResponse } from "@/types";

interface FileExplorerProps {
  initialPath: string;
}

interface FolderDestination {
  path: string;
  name: string;
  depth: number;
}

function formatFolderPath(path: string) {
  return path.split("/").filter(Boolean).join(" / ");
}

export function FileExplorer({ initialPath }: FileExplorerProps) {
  const [path, setPath] = useState(initialPath);
  const [items, setItems] = useState<FileItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<FileItem | null>(null);
  const [showUploadZone, setShowUploadZone] = useState(false);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [previewItem, setPreviewItem] = useState<FileItem | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [moveItem, setMoveItem] = useState<FileItem | null>(null);
  const [folders, setFolders] = useState<FolderDestination[]>([]);
  const [selectedDestination, setSelectedDestination] = useState("");
  const [isLoadingFolders, setIsLoadingFolders] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);

  // Fetch files
  const fetchFiles = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(
        `/api/files/list?path=${encodeURIComponent(path)}`,
        { cache: "no-store" }
      );
      const data: ApiResponse<PaginatedResponse<FileItem>> =
        await response.json();

      if (!data.success) {
        throw new Error(data.error || "Failed to fetch files");
      }

      setItems(data.data?.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch files");
      setItems([]);
    } finally {
      setIsLoading(false);
    }
  }, [path]);

  // Initial fetch
  useEffect(() => {
    fetchFiles();
  }, [fetchFiles]);

  // Update path when initialPath changes
  useEffect(() => {
    setPath(initialPath);
  }, [initialPath]);

  // Handle download
  const handleDownload = async (item: FileItem) => {
    try {
      const response = await fetch("/api/files/download-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: item.key }),
      });

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || "Failed to get download URL");
      }

      // Open download URL in new tab
      window.open(data.data.downloadUrl, "_blank");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Download failed");
    }
  };

  // Handle delete
  const handleDelete = async (item: FileItem) => {
    if (!confirm(`Are you sure you want to delete "${item.name}"?`)) {
      return;
    }

    try {
      const response = await fetch("/api/files/delete", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: item.key,
          recursive: item.type === "folder",
        }),
      });

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || "Failed to delete");
      }

      // Refresh file list
      fetchFiles();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Delete failed");
    }
  };

  // Handle rename
  const handleRename = async (item: FileItem) => {
    const newName = prompt("Enter new name:", item.name);
    if (!newName || newName === item.name) {
      return;
    }

    try {
      const response = await fetch("/api/files/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourcePath: item.key,
          newName,
        }),
      });

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || "Failed to rename");
      }

      // Refresh file list
      fetchFiles();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Rename failed");
    }
  };

  const getMoveDestinations = (item: FileItem | null) => {
    if (!item) return folders;

    const parentPath = item.key.split("/").slice(0, -1).join("/");
    return folders.filter((folder) => {
      if (folder.path === parentPath) return false;
      if (folder.path === item.key) return false;
      if (item.type === "folder" && folder.path.startsWith(`${item.key}/`)) {
        return false;
      }
      return true;
    });
  };

  const openMoveDialog = async (item: FileItem) => {
    setMoveItem(item);
    setSelectedDestination("");
    setMoveError(null);
    setIsLoadingFolders(true);

    try {
      const response = await fetch(
        `/api/files/folders?sourcePath=${encodeURIComponent(item.key)}&sourceType=${encodeURIComponent(item.type)}`,
        { cache: "no-store" }
      );
      const data: ApiResponse<{ folders: FolderDestination[] }> =
        await response.json();

      if (!data.success) {
        throw new Error(data.message || data.error || "Failed to list folders");
      }

      const nextFolders = data.data?.folders || [];
      setFolders(nextFolders);
      const destinations = nextFolders.filter((folder) => {
        const parentPath = item.key.split("/").slice(0, -1).join("/");
        if (folder.path === parentPath) return false;
        if (folder.path === item.key) return false;
        if (item.type === "folder" && folder.path.startsWith(`${item.key}/`)) {
          return false;
        }
        return true;
      });
      setSelectedDestination(destinations[0]?.path || "");
    } catch (err) {
      setMoveError(err instanceof Error ? err.message : "Failed to list folders");
      setFolders([]);
    } finally {
      setIsLoadingFolders(false);
    }
  };

  const closeMoveDialog = (force = false) => {
    if (isMoving && !force) return;
    setMoveItem(null);
    setSelectedDestination("");
    setMoveError(null);
  };

  const handleMoveConfirm = async () => {
    if (!moveItem || !selectedDestination) return;

    setIsMoving(true);
    setMoveError(null);

    try {
      const response = await fetch("/api/files/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourcePath: moveItem.key,
          destinationPath: selectedDestination,
          sourceType: moveItem.type,
        }),
      });

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.message || data.error || "Failed to move");
      }

      closeMoveDialog(true);
      fetchFiles();
    } catch (err) {
      setMoveError(err instanceof Error ? err.message : "Move failed");
    } finally {
      setIsMoving(false);
    }
  };

  // Handle preview
  const handlePreview = (item: FileItem) => {
    setPreviewItem(item);
    setIsPreviewOpen(true);
  };

  // Close preview
  const handleClosePreview = () => {
    setIsPreviewOpen(false);
    setPreviewItem(null);
  };

  // Handle create folder
  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) {
      return;
    }

    try {
      const response = await fetch("/api/files/create-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentPath: path,
          folderName: newFolderName.trim(),
        }),
      });

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || "Failed to create folder");
      }

      // Reset and refresh
      setNewFolderName("");
      setIsCreatingFolder(false);
      fetchFiles();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Create folder failed");
    }
  };

  const moveDestinations = getMoveDestinations(moveItem);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b p-3 lg:flex-row lg:items-center lg:justify-between lg:p-4">
        <Breadcrumb path={path} className="w-full min-w-0 lg:w-auto lg:flex-1" />
        <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchFiles()}
            disabled={isLoading}
            className="min-w-0 px-2 text-xs sm:min-w-28 sm:px-3 sm:text-sm"
          >
            <RefreshCw
              className={`h-4 w-4 mr-1.5 sm:mr-2 ${isLoading ? "animate-spin" : ""}`}
            />
            <span className="truncate">Refresh</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsCreatingFolder(true)}
            className="min-w-0 px-2 text-xs sm:min-w-28 sm:px-3 sm:text-sm"
          >
            <FolderPlus className="h-4 w-4 mr-1.5 sm:mr-2" />
            <span className="hidden sm:inline">New Folder</span>
            <span className="sm:hidden">Folder</span>
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={() => setShowUploadZone(!showUploadZone)}
            className="min-w-0 px-2 text-xs sm:min-w-28 sm:px-3 sm:text-sm"
          >
            <Upload className="h-4 w-4 mr-1.5 sm:mr-2" />
            <span className="truncate">Upload</span>
          </Button>
        </div>
      </div>

      {/* Create folder input */}
      {isCreatingFolder && (
        <div className="grid gap-2 border-b bg-muted/50 p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:p-4">
          <input
            type="text"
            placeholder="Folder name"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreateFolder();
              if (e.key === "Escape") setIsCreatingFolder(false);
            }}
            className="min-w-0 rounded-md border bg-background px-3 py-2"
            autoFocus
          />
          <Button size="sm" onClick={handleCreateFolder} className="w-full sm:w-auto">
            Create
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsCreatingFolder(false)}
            className="w-full sm:w-auto"
          >
            Cancel
          </Button>
        </div>
      )}

      {/* Upload zone */}
      {showUploadZone && (
        <div className="border-b p-3 sm:p-4">
          <UploadZone
            currentPath={path}
            onUploadComplete={() => {
              fetchFiles();
            }}
          />
        </div>
      )}

      {/* Error message */}
      {error && (
        <div className="border-b bg-destructive/10 p-3 text-sm text-destructive sm:p-4">
          {error}
        </div>
      )}

      {/* File list */}
      <div className="min-h-0 flex-1 overflow-auto p-2 sm:p-3 lg:p-4">
        <FileList
          items={items}
          isLoading={isLoading}
          onDownload={handleDownload}
          onDelete={handleDelete}
          onRename={handleRename}
          onMove={openMoveDialog}
          onPreview={handlePreview}
          selectedItem={selectedItem}
          onSelectItem={setSelectedItem}
        />
      </div>

      {/* Preview modal */}
      <FilePreview
        item={previewItem}
        isOpen={isPreviewOpen}
        onClose={handleClosePreview}
        onDownload={handleDownload}
      />

      <Dialog open={!!moveItem} onOpenChange={(open) => !open && closeMoveDialog()}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] max-w-lg overflow-hidden rounded-md p-0 sm:max-h-[85vh] sm:w-[calc(100vw-2rem)]">
          <DialogHeader className="border-b px-4 py-4 text-left">
            <DialogTitle>Move item</DialogTitle>
            <DialogDescription className="break-words">
              Choose a folder under home for {moveItem?.name}.
              {moveItem && (
                <span className="mt-1 block text-xs">
                  Current location: {formatFolderPath(moveItem.key)}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="px-3 py-3 sm:px-4">
            {moveError && (
              <div className="mb-3 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {moveError}
              </div>
            )}

            {isLoadingFolders ? (
              <div className="space-y-2">
                {[...Array(4)].map((_, index) => (
                  <div
                    key={index}
                    className="h-12 animate-pulse rounded-md bg-muted"
                  />
                ))}
              </div>
            ) : moveDestinations.length === 0 ? (
              <div className="rounded-md border px-3 py-6 text-center text-sm text-muted-foreground">
                No available destination folders.
              </div>
            ) : (
              <div className="max-h-[52dvh] overflow-y-auto rounded-md border border-muted-foreground/25 sm:max-h-[45vh]">
                {moveDestinations.map((folder) => (
                  <button
                    key={folder.path}
                    type="button"
                    onClick={() => setSelectedDestination(folder.path)}
                    className={`flex w-full items-center gap-3 border-b border-muted-foreground/20 px-3 py-3 text-left last:border-b-0 hover:bg-accent ${
                      selectedDestination === folder.path ? "bg-accent" : ""
                    }`}
                  >
                    <Folder className="h-5 w-5 shrink-0 text-blue-500" />
                    <span
                      className="min-w-0 flex-1"
                      style={{ paddingLeft: `${Math.min(folder.depth, 4) * 12}px` }}
                    >
                      <span className="block truncate font-medium">
                        {folder.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {formatFolderPath(folder.path)}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 border-t px-3 py-3 sm:px-4 [&>button]:w-full sm:[&>button]:w-auto">
            <Button
              variant="outline"
              onClick={() => closeMoveDialog()}
              disabled={isMoving}
            >
              Cancel
            </Button>
            <Button
              onClick={handleMoveConfirm}
              disabled={!selectedDestination || isLoadingFolders || isMoving}
            >
              {isMoving ? "Moving..." : "Move here"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
