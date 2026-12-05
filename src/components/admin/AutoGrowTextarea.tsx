import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react';

/** A textarea that grows to fit its text (from 3 lines up to 60% of the screen, then it scrolls) */
export default function AutoGrowTextarea({ className = '', value, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
    const ref = useRef<HTMLTextAreaElement>(null);

    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        el.style.height = 'auto';
        // +2 for the top and bottom border, which scrollHeight leaves out
        el.style.height = `${Math.min(el.scrollHeight + 2, window.innerHeight * 0.6)}px`;
    }, [value]);

    return <textarea ref={ref} rows={3} value={value} className={`resize-y overflow-y-auto ${className}`} {...props} />;
}
