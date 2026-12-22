import React from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import { LuMegaphone } from 'react-icons/lu';
import YouTube from './YouTube';
import code from './Code';
import { LinkedInEmbed, TwitterEmbed } from './SocialEmbed';

const YTComponent = ({ children }) => <YouTube videoId={children} />;

const BlockquoteComponent = ({ children }) => (
  <blockquote className='my-8 rounded-lg border border-green-200 bg-green-50 px-5 py-3 not-italic text-slate-700 dark:border-green-900 dark:bg-green-950/40 dark:text-slate-100'>
    {children}
  </blockquote>
);

const OrangeComponent = ({ children }) => (
  <span className='rounded-sm bg-orange-100 px-1 text-orange-800 dark:bg-orange-900/50 dark:text-orange-200'>
    {children}
  </span>
);

const NoteComponent = ({ heading, children }) => (
  <span role='note' className='my-8 block overflow-hidden rounded-lg border border-orange-300 dark:border-orange-700'>
    <strong className='flex items-center gap-2 bg-orange-700 px-4 py-2 text-orange-50'>
      <LuMegaphone aria-hidden='true' className='shrink-0' /> {heading}
    </strong>
    <span className='block bg-orange-50 px-4 py-3 text-orange-900 dark:bg-orange-950/30 dark:text-orange-100'>
      {children}
    </span>
  </span>
);

const TableComponent = ({ children }) => (
  <div className='my-8 max-w-full overflow-x-auto'>
    <table className='my-0'>{children}</table>
  </div>
);

const ImageComponent = ({ node, ...props }) => (
  // Markdown can contain external and content-managed images, so a native responsive image is intentional here.
  // eslint-disable-next-line @next/next/no-img-element
  <img {...props} className='h-auto max-w-full rounded-lg' alt={props.alt || ''} loading='lazy' />
);

// Fenced code renders its own figure (Code.jsx: language bar, Copy button,
// scroller) and a ```mermaid block renders a diagram, so neither sits inside
// a <pre>. The code element is told it's a block, since react-markdown no
// longer says whether code is inline.
const PreComponent = ({ children }) => (
  <>
    {React.Children.map(children, (child) =>
      React.isValidElement(child) ? React.cloneElement(child, { block: true }) : child
    )}
  </>
);

export const articleMarkdownComponents = {
  pre: PreComponent,
  youtube: YTComponent,
  linkedin: LinkedInEmbed,
  twitter: TwitterEmbed,
  blockquote: BlockquoteComponent,
  highlight: OrangeComponent,
  note: NoteComponent,
  table: TableComponent,
  img: ImageComponent,
  code
};

// Notion lets a page jump heading levels (h3 straight to h5). Screen-reader
// users navigate by level, so each heading is pulled up to at most one level
// below the one before it. The h1 is the page title, so the body starts at h2.
const rehypeCloseHeadingGaps = () => (tree) => {
  let previous = 1;
  const visit = (node) => {
    const match = node.type === 'element' && /^h([1-6])$/.exec(node.tagName);
    if (match) {
      const level = Math.min(Math.max(Number(match[1]), 2), previous + 1);
      node.tagName = `h${level}`;
      previous = level;
      return;
    }
    node.children?.forEach(visit);
  };
  visit(tree);
};

// Headings get a quiet "#" link appended (styled in globals.css) rather than
// being wrapped in a link: wrapped, every heading inherited the green
// underlined link style and read as a link, and screen readers announced
// each section as one.
const autolinkHeadings = [
  rehypeAutolinkHeadings,
  {
    behavior: 'append',
    properties: { className: ['heading-anchor'], ariaLabel: 'Link to this section' },
    content: { type: 'text', value: '#' }
  }
];

const Article = ({ mdxSource }) => (
  <article
    id='post'
    className='prose prose-slate max-w-none text-[1.0625rem] leading-[1.7] dark:prose-invert lg:text-lg lg:leading-8
      prose-headings:scroll-mt-24 prose-headings:font-Neuton prose-headings:font-semibold prose-headings:leading-tight prose-headings:text-slate-900 dark:prose-headings:text-white
      prose-h2:mb-3 prose-h2:mt-10 prose-h2:text-[1.75rem] lg:prose-h2:mt-12 lg:prose-h2:text-4xl
      prose-h3:mb-2 prose-h3:mt-8 prose-h3:text-[1.375rem] lg:prose-h3:mt-9 lg:prose-h3:text-2xl
      prose-h4:mb-2 prose-h4:mt-7 prose-h4:text-xl prose-h5:mb-2 prose-h5:mt-6 prose-h5:text-lg prose-h6:mb-2 prose-h6:mt-6 prose-h6:text-base
      prose-p:my-4 sm:prose-p:my-5 lg:prose-p:text-lg
      prose-a:font-medium prose-a:text-green-700 prose-a:underline prose-a:decoration-green-700/40 prose-a:underline-offset-4
      hover:prose-a:decoration-green-700 dark:prose-a:text-green-300 dark:prose-a:decoration-green-300/40
      prose-li:my-1.5 prose-hr:my-8 lg:prose-hr:my-10
      prose-code:break-words prose-code:text-[0.875em] prose-code:font-medium prose-code:before:content-none prose-code:after:content-none
      prose-th:whitespace-nowrap prose-th:px-3 prose-th:py-2.5 prose-th:text-[0.9375rem] sm:prose-th:px-4 sm:prose-th:py-3 prose-td:px-3 prose-td:py-2.5 sm:prose-td:px-4 sm:prose-td:py-3'
  >
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeRaw, rehypeCloseHeadingGaps, rehypeSlug, autolinkHeadings]}
      components={articleMarkdownComponents}
    >
      {mdxSource}
    </ReactMarkdown>
  </article>
);

export default Article;
