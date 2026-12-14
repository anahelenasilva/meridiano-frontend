import { cn } from "@/lib/utils";
import { ArrowLeft } from "lucide-react";
import type { MouseEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";

interface BackButtonProps {
  fallback: string;
  fallbackLabel?: string;
  className?: string;
}

function isPlainLeftClick(e: MouseEvent) {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

export function BackButton({ fallback, fallbackLabel = "Back", className }: BackButtonProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const hasHistory = location.key !== "default";

  return (
    <Link
      to={fallback}
      onClick={(e) => {
        if (!hasHistory || !isPlainLeftClick(e)) return;
        e.preventDefault();
        navigate(-1);
      }}
      className={cn(
        "mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground",
        className,
      )}
    >
      <ArrowLeft className="h-4 w-4" /> {hasHistory ? "Back" : fallbackLabel}
    </Link>
  );
}
