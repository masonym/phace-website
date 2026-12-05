interface MdNode {
    type: string;
    value?: string;
    children?: MdNode[];
}

function splitLines(node: MdNode) {
    if (!node.children) return;
    node.children = node.children.flatMap(child => {
        if (child.type === 'text' && child.value?.includes('\n')) {
            return child.value.split('\n').flatMap((line, i): MdNode[] =>
                i === 0 ? [{ type: 'text', value: line }] : [{ type: 'break' }, { type: 'text', value: line }]
            );
        }
        splitLines(child);
        return [child];
    });
}

/**
 * Remark plugin: every line break in the text shows as a line break. Plain Markdown joins
 * single-newline lines into one, which ran consent form lists pasted from Word together.
 */
export function remarkLineBreaks() {
    return (tree: MdNode) => splitLines(tree);
}
