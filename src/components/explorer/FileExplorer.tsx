// ================================
// File Explorer - Main Component
// ================================

"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { FolderPlus, RefreshCw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Breadcrumb } from "./Breadcrumb";
import { FileList } from "./FileList";
import { UploadZone } from "./UploadZone";
import { FilePreview } from "./FilePreview";
import type { FileItem, PaginatedResponse, ApiResponse } from "@/types";

interface FileExplorerProps {
  initialPath: string;
}

export function FileExplorer({ initialPath }: FileExplorerProps) {
  const router = useRouter();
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

  // Fetch files
  const fetchFiles = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(
        `/api/files/list?path=${encodeURIComponent(path)}`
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

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b">
        <Breadcrumb path={path} />
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchFiles()}
            disabled={isLoading}
          >
            <RefreshCw
              className={`h-4 w-4 mr-2 ${isLoading ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsCreatingFolder(true)}
          >
            <FolderPlus className="h-4 w-4 mr-2" />
            New Folder
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={() => setShowUploadZone(!showUploadZone)}
          >
            <Upload className="h-4 w-4 mr-2" />
            Upload
          </Button>
        </div>
      </div>

      {/* Create folder input */}
      {isCreatingFolder && (
        <div className="flex items-center gap-2 p-4 bg-muted/50 border-b">
          <input
            type="text"
            placeholder="Folder name"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreateFolder();
              if (e.key === "Escape") setIsCreatingFolder(false);
            }}
            className="flex-1 px-3 py-2 border rounded-md bg-background"
            autoFocus
          />
          <Button size="sm" onClick={handleCreateFolder}>
            Create
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsCreatingFolder(false)}
          >
            Cancel
          </Button>
        </div>
      )}

      {/* Upload zone */}
      {showUploadZone && (
        <div className="p-4 border-b">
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
        <div className="p-4 bg-destructive/10 text-destructive border-b">
          {error}
        </div>
      )}

      {/* File list */}
      <div className="flex-1 overflow-auto p-4">
        <FileList
          items={items}
          isLoading={isLoading}
          onDownload={handleDownload}
          onDelete={handleDelete}
          onRename={handleRename}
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
    </div>
  );
}
