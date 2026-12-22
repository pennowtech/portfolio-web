import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useTheme } from 'next-themes';
import MermaidDiagram from '@components/MermaidDiagram';

// Diagrams (```mermaid blocks) are drawn by the shared MermaidDiagram:
// picture first, with its code and a Copy button one click away.
const ChatMermaid = ({ code }) => {
  const { resolvedTheme } = useTheme();
  return <MermaidDiagram code={code} dark={resolvedTheme === 'dark'} compact />;
};

export const MarkdownMessage = ({ content }) => (
  <div className='space-y-2 font-sans'>
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        code: ({ node, inline, className, children, ...props }) => {
          const lang = /language-(\w+)/.exec(className || '')?.[1];
          const text = String(children).replace(/\n$/, '');
          if (!inline && lang === 'mermaid') return <ChatMermaid code={text} />;
          if (inline) {
            return (
              <code
                className='rounded bg-[#f7f1e3] px-1.5 py-0.5 font-mono text-xs font-medium text-[#8d422b] dark:bg-[#191a18] dark:text-[#f2b799]'
                {...props}
              >
                {children}
              </code>
            );
          }
          return (
            <pre className='my-2.5 overflow-x-auto rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] p-3 font-mono text-xs text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6]'>
              <code {...props}>{children}</code>
            </pre>
          );
        },
        p: ({ children }) => <p className='mb-2 last:mb-0 leading-relaxed font-sans'>{children}</p>,
        ul: ({ children }) => <ul className='list-disc pl-5 mb-2 space-y-1 font-sans'>{children}</ul>,
        ol: ({ children }) => <ol className='list-decimal pl-5 mb-2 space-y-1 font-sans'>{children}</ol>,
        li: ({ children }) => <li className='leading-relaxed font-sans'>{children}</li>,
        h1: ({ children }) => (
          <h3 className='mt-3 mb-1 font-sans text-sm font-bold text-[#302821] dark:text-[#faf3e6]'>{children}</h3>
        ),
        h2: ({ children }) => (
          <h3 className='mt-3 mb-1 font-sans text-sm font-bold text-[#302821] dark:text-[#faf3e6]'>{children}</h3>
        ),
        h3: ({ children }) => (
          <h4 className='mt-2 mb-1 font-sans text-xs font-bold text-[#302821] dark:text-[#faf3e6]'>{children}</h4>
        ),
        blockquote: ({ children }) => (
          <blockquote className='my-2 border-l-2 border-[#d38b30] py-1 pl-3 font-sans italic text-[#635648] dark:text-[#c9bbaa]'>
            {children}
          </blockquote>
        ),
        del: ({ children }) => <del className='text-[#635648] dark:text-[#c9bbaa]'>{children}</del>,
        a: ({ children, href }) => (
          <a
            href={href}
            target='_blank'
            rel='noopener noreferrer'
            className='font-medium text-[#145b43] underline decoration-[#145b43]/40 underline-offset-2 hover:text-[#104a36] dark:text-[#88dbb6] dark:decoration-[#88dbb6]/40'
          >
            {children}
          </a>
        ),
        table: ({ children }) => (
          <div className='my-2.5 overflow-x-auto rounded-lg border border-[#dfd7c8] dark:border-[#463f37]'>
            <table className='w-full border-collapse text-left text-[12px]'>{children}</table>
          </div>
        ),
        thead: ({ children }) => <thead className='bg-[#f7f1e3] dark:bg-[#191a18]'>{children}</thead>,
        tbody: ({ children }) => <tbody className='divide-y divide-[#dfd7c8] dark:divide-[#463f37]'>{children}</tbody>,
        tr: ({ children }) => <tr>{children}</tr>,
        th: ({ children }) => (
          <th className='whitespace-nowrap px-2.5 py-1.5 font-bold text-[#302821] dark:text-[#faf3e6]'>{children}</th>
        ),
        td: ({ children }) => <td className='px-2.5 py-1.5 align-top text-[#302821] dark:text-[#faf3e6]'>{children}</td>
      }}
    >
      {content}
    </ReactMarkdown>
  </div>
);

export default MarkdownMessage;
