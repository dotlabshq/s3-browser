// ================================
// File List Component
// ================================

"use client";

import { FileItem } from "./FileItem";
import type { FileItem as FileItemType } from "@/types";
import { FolderOpen } from "lucide-react";

interface FileListProps {
  items: FileItemType[];
  isLoading?: boolean;
  onDownload?: (item: FileItemType) => void;
  onDelete?: (item: FileItemType) => void;
  onRename?: (item: FileItemType) => void;
  onPreview?: (item: FileItemType) => void;
  selectedItem?: FileItemType | null;
  onSelectItem?: (item: FileItemType | null) => void;
}

export function FileList({
  items,
  isLoading,
  onDownload,
  onDelete,
  onRename,
  onPreview,
  selectedItem,
  onSelectItem,
}: FileListProps) {
  if (isLoading) {
    return (
      <div className="space-y-2">
        {[...Array(5)].map((_, i) => (
          <div
            key={i}
            className="h-16 bg-muted/50 rounded-lg animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
        <FolderOpen className="h-16 w-16 mb-4 opacity-50" />
        <p className="text-lg font-medium">This folder is empty</p>
        <p className="text-sm">Upload files or create a new folder to get started</p>
      </div>
    );
  }

  // Sort: folders first, then files, alphabetically
  const sortedItems = [...items].sort((a, b) => {
    if (a.type !== b.type) {
      return a.type === "folder" ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  return (
    <div className="space-y-1">
      {sortedItems.map((item) => (
        <FileItem
          key={item.key}
          item={item}
          onDownload={onDownload}
          onDelete={onDelete}
          onRename={onRename}
          onPreview={onPreview}
          isSelected={selectedItem?.key === item.key}
          onSelect={onSelectItem}
        />
      ))}
    </div>
  );
}
