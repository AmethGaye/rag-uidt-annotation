import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface SafeMarkdownProps {
  content: string;
  emptyPlaceholder?: string;
}

/**
 * Renders Markdown safely without raw HTML support (no rehype-raw).
 * Any raw HTML tags present in LLM outputs or corpus context remain inert text.
 */
export function SafeMarkdown({
  content,
  emptyPlaceholder = 'Aucun contenu.',
}: SafeMarkdownProps) {
  const trimmed = content.trim();
  if (!trimmed) {
    return <span className="empty-text">{emptyPlaceholder}</span>;
  }

  return (
    <div className="markdown-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          img: ({ alt }) => alt ? <span>{alt}</span> : null,
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
