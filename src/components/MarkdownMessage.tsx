import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface MarkdownMessageProps {
  content: string;
  /** Set when rendering inside an accent-colored bubble (user messages). */
  inverted?: boolean;
}

export const MarkdownMessage = memo(function MarkdownMessage({ content, inverted = false }: MarkdownMessageProps) {
  return (
    <div className={`md-message break-words ${inverted ? "md-message-inverted" : ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ children, href }) => (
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
});
