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
  onMove?: (item: FileItemType) => void;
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
  onMove,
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
            className="h-20 animate-pulse rounded-md bg-muted/50 md:h-16"
          />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center px-4 py-12 text-center text-muted-foreground sm:py-16">
        <FolderOpen className="mb-4 h-12 w-12 opacity-50 sm:h-16 sm:w-16" />
        <p className="text-base font-medium sm:text-lg">This folder is empty</p>
        <p className="max-w-sm text-sm">Upload files or create a new folder to get started</p>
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
    <div className="space-y-2">
      {sortedItems.map((item) => (
        <FileItem
          key={item.key}
          item={item}
          onDownload={onDownload}
          onDelete={onDelete}
          onRename={onRename}
          onMove={onMove}
          onPreview={onPreview}
          isSelected={selectedItem?.key === item.key}
          onSelect={onSelectItem}
        />
      ))}
    </div>
  );
}
