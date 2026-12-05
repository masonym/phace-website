import { v4 as uuidv4 } from 'uuid';
import type { Question } from '@/types/consentForm';

/** In the order the builder lists them */
export const QUESTION_TYPE_LABELS: Record<Question['type'], string> = {
    text: 'Text answer',
    checkbox: 'Checkbox',
    radio: 'Radio (pick one)',
    dropdown: 'Dropdown',
    'yes-no': 'Yes / No',
    markdown: 'Text block (no answer)',
};

/** The text clients read for a question: a text block shows its content, every other type shows its label */
export function visibleText(q: Question): string {
    return q.type === 'markdown' ? q.content || q.label : q.label;
}

/**
 * Turns a question into another type in place of deleting and remaking it. Keeps its id, required flag
 * and the text clients read, and keeps the options when moving between checkbox, radio and dropdown.
 */
export function changeQuestionType(q: Question, type: Question['type']): Question {
    if (q.type === type) return q;
    const text = visibleText(q);
    const base = { id: q.id, required: q.required, label: text };
    const options = 'options' in q && q.options.length > 0 ? q.options : [{ id: uuidv4(), label: 'Option 1' }];

    switch (type) {
        case 'markdown':
            // A text block's label is never shown, so the old label stays as its name in the builder
            return { id: q.id, required: false, label: q.label, type, content: text };
        case 'text':
            return { ...base, type, placeholder: 'Enter your answer' };
        case 'checkbox':
        case 'radio':
        case 'dropdown':
            return { ...base, type, options };
        case 'yes-no':
            return { ...base, type };
    }
}
