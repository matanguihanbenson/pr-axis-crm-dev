import Link from "next/link";
import type { ReactNode } from "react";
import { getArticleByPath } from "@/lib/guides-content";

const TOKEN = /(\*\*[^*]+\*\*|\[\[[^\]]+\]\])/g;

/**
 * Renders the marks in article copy: `**label**` is a bold screen label, and
 * `[[topic/article]]` is a link that shows the other article's own title. The
 * text is split, never parsed as HTML.
 */
export function HelpText({ text }: { text: string }) {
  const parts: ReactNode[] = text
    .split(TOKEN)
    .filter((part) => part !== "")
    .map((part, index) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={index} className="font-semibold text-ink">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith("[[") && part.endsWith("]]")) {
        const article = getArticleByPath(part.slice(2, -2));
        if (!article) return <span key={index}>{part}</span>;
        return (
          <Link
            key={index}
            href={`/support/guides/${article.topic}/${article.slug}`}
            className="text-accent underline-offset-2 hover:underline"
          >
            {article.title}
          </Link>
        );
      }
      return <span key={index}>{part}</span>;
    });
  return <>{parts}</>;
}
