import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * The one guide-body renderer. Raw HTML is skipped and no rehype-raw plugin is
 * loaded, so a guide can never inject markup, and nothing here uses
 * dangerouslySetInnerHTML.
 */
const COMPONENTS: Components = {
  h2: ({ children }) => (
    <h2 className="mt-6 mb-2 text-base font-semibold text-ink first:mt-0">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-5 mb-2 text-sm font-semibold text-ink">{children}</h3>
  ),
  p: ({ children }) => <p className="mb-3 text-sm leading-relaxed text-ink">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  ul: ({ children }) => <ul className="mb-3 list-disc space-y-1 pl-5 text-sm text-ink">{children}</ul>,
  ol: ({ children }) => (
    <ol className="mb-3 list-decimal space-y-1 pl-5 text-sm text-ink">{children}</ol>
  ),
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  a: ({ href, children }) => (
    <a
      href={href}
      className="text-accent underline-offset-2 hover:underline"
      target={href?.startsWith("http") ? "_blank" : undefined}
      rel={href?.startsWith("http") ? "noreferrer" : undefined}
    >
      {children}
    </a>
  ),
  code: ({ children }) => (
    <code className="rounded-control bg-raised px-1 py-0.5 font-mono text-xs text-ink">
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="mb-3 overflow-x-auto rounded-control border border-hairline bg-raised p-3 text-xs text-ink">
      {children}
    </pre>
  ),
  blockquote: ({ children }) => (
    <blockquote className="mb-3 border-l-2 border-hairline pl-3 text-sm text-muted">
      {children}
    </blockquote>
  ),
  img: ({ src, alt }) => (
    // Guide images are content, sized by the page, so plain img keeps the
    // markdown source's own dimensions rather than a fixed layout box.
    <img src={typeof src === "string" ? src : undefined} alt={alt ?? ""} loading="lazy" />
  ),
  table: ({ children }) => (
    <div className="mb-3 overflow-x-auto">
      <table className="w-full border-collapse text-sm text-ink">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b border-hairline px-2 py-1 text-left font-semibold">{children}</th>
  ),
  td: ({ children }) => <td className="border-b border-hairline px-2 py-1">{children}</td>,
};

export function GuideMarkdown({ body }: { body: string }) {
  return (
    <div>
      <Markdown remarkPlugins={[remarkGfm]} skipHtml components={COMPONENTS}>
        {body}
      </Markdown>
    </div>
  );
}
