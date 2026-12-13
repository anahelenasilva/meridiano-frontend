import { useArchiveArticle } from "@/hooks/useApi";
import { Archive, ArchiveRestore } from "lucide-react";

interface ArchiveButtonProps {
  articleId: string;
  archivedAt: string | null;
  size?: "sm" | "md" | "lg";
}

const iconSizeClasses = {
  sm: "h-4 w-4",
  md: "h-5 w-5",
  lg: "h-6 w-6",
};

// ArticleCard renders this at "sm" in a tight row of icon buttons, matching its
// bookmark button's plain p-1. Everywhere else it sits in the detail page's action
// row next to an h-9 Edit button, so it gets a fixed square that lines up with it.
const buttonSizeClasses = {
  sm: "p-1 hover:text-primary",
  md: "h-9 w-9 justify-center rounded-full hover:bg-accent hover:text-accent-foreground",
  lg: "h-10 w-10 justify-center rounded-full hover:bg-accent hover:text-accent-foreground",
};

export default function ArchiveButton({
  articleId,
  archivedAt,
  size = "md",
}: ArchiveButtonProps) {
  const archiveMutation = useArchiveArticle(articleId);
  const isArchived = archivedAt !== null;
  const label = isArchived ? "Unarchive" : "Archive";

  const handleClick = (event: React.MouseEvent) => {
    // Archiving is not navigation, so a click never activates a link this
    // button sits inside.
    event.preventDefault();
    event.stopPropagation();

    archiveMutation.mutate(isArchived ? "unarchive" : "archive");
  };

  const Icon = isArchived ? ArchiveRestore : Archive;

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={archiveMutation.isPending}
      className={`flex shrink-0 items-center text-muted-foreground ${buttonSizeClasses[size]} transition-colors disabled:opacity-50 disabled:cursor-not-allowed`}
      title={label}
      aria-label={label}
    >
      <Icon className={iconSizeClasses[size]} />
    </button>
  );
}
