import Markdown, { type Components } from "react-markdown";

const components: Components = {
  h1: ({ children }) => <h1 className="mb-6 text-3xl font-semibold tracking-tight">{children}</h1>,
  h2: ({ children }) => <h2 className="mt-10 mb-3 text-xl font-semibold tracking-tight">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-6 mb-2 text-lg font-semibold">{children}</h3>,
  p: ({ children }) => <p className="mb-4 leading-7">{children}</p>,
  ul: ({ children }) => <ul className="mb-4 ml-6 list-disc space-y-1">{children}</ul>,
  ol: ({ children }) => <ol className="mb-4 ml-6 list-decimal space-y-1">{children}</ol>,
  a: ({ href, children }) => (
    <a href={href} className="text-primary underline underline-offset-4">
      {children}
    </a>
  ),
  blockquote: ({ children }) => (
    <blockquote className="bg-muted/50 mb-6 rounded-md border-l-4 border-amber-500 px-4 py-3 [&>p]:mb-0">
      {children}
    </blockquote>
  ),
  code: ({ children }) => <code className="bg-muted rounded px-1 py-0.5 font-mono text-sm">{children}</code>,
};

/**
 * Renders operator-supplied Markdown (content/legal/*.md). Raw HTML is dropped (`skipHtml`, no rehype-raw)
 * and react-markdown's default URL filter removes javascript: and other unsafe link targets.
 */
export function LegalMarkdown({ source }: { source: string }) {
  return (
    <Markdown skipHtml components={components}>
      {source}
    </Markdown>
  );
}
