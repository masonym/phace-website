import ReactMarkdown, { type Components } from 'react-markdown';
import { remarkLineBreaks } from '@/lib/utils/markdownLineBreaks';

// Tailwind's reset zeroes paragraph margins and list bullets, and the site has no typography plugin,
// so the spacing a blank line means in the admin text has to be given here
const components: Components = {
    p: ({ node, ...props }) => <p className="mb-3 last:mb-0" {...props} />,
    ul: ({ node, ...props }) => <ul className="list-disc pl-5 mb-3 last:mb-0 space-y-1" {...props} />,
    ol: ({ node, ...props }) => <ol className="list-decimal pl-5 mb-3 last:mb-0 space-y-1" {...props} />,
    h1: ({ node, ...props }) => <h1 className="text-lg font-semibold mb-2" {...props} />,
    h2: ({ node, ...props }) => <h2 className="text-base font-semibold mb-2" {...props} />,
    h3: ({ node, ...props }) => <h3 className="font-semibold mb-2" {...props} />,
    a: ({ node, ...props }) => <a className="underline text-accent" target="_blank" rel="noopener noreferrer" {...props} />,
};

/** Renders consent form text written in the admin: blank lines start a new paragraph, single line breaks are kept */
export default function FormMarkdown({ children }: { children: string }) {
    return (
        <ReactMarkdown remarkPlugins={[remarkLineBreaks]} components={components}>
            {children}
        </ReactMarkdown>
    );
}
