// ================================
// Permission Badge Component
// ================================

import { Badge } from "@/components/ui/badge";
import { Shield, Edit3, Eye } from "lucide-react";
import type { PermissionLevel } from "@/types";

interface PermissionBadgeProps {
  level: PermissionLevel | null | undefined;
  showIcon?: boolean;
  className?: string;
}

const permissionConfig: Record<
  PermissionLevel,
  { label: string; variant: "owner" | "editor" | "viewer"; icon: typeof Shield }
> = {
  OWNER: { label: "Owner", variant: "owner", icon: Shield },
  EDITOR: { label: "Editor", variant: "editor", icon: Edit3 },
  VIEWER: { label: "Viewer", variant: "viewer", icon: Eye },
};

export function PermissionBadge({
  level,
  showIcon = true,
  className,
}: PermissionBadgeProps) {
  if (!level) {
    return null;
  }

  const config = permissionConfig[level];
  const Icon = config.icon;

  return (
    <Badge variant={config.variant} className={className}>
      {showIcon && <Icon className="mr-1 h-3 w-3" />}
      {config.label}
    </Badge>
  );
}
