import type { ConsentForm, ConsentFormSection, Question } from '@/types/consentForm';

export type ConsentAnswerValue = string | string[] | boolean;
/** What ConsentFormRenderer collects: one entry per question ID ("agreed" for legacy single-text forms) */
export type ConsentFormValues = Record<string, { value: ConsentAnswerValue; timestamp?: string } | undefined>;

export interface ConsentAnswer {
    questionId: string;
    question: string;
    answer: string;
    timestamp: string;
}

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, fallback = '') => typeof value === 'string' ? value : fallback;
const optionalText = (value: unknown) => typeof value === 'string' && value !== '' ? value : undefined;
const stringArray = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

function normalizeOptions(value: unknown): Array<{ id: string; label: string }> {
    if (!Array.isArray(value)) return [];
    return value.flatMap(option => {
        if (!isRecord(option) || typeof option.id !== 'string' || typeof option.label !== 'string') return [];
        return [{ id: option.id, label: option.label }];
    });
}

function isQuestionInput(input: unknown): input is UnknownRecord & { id: string; type: string } {
    if (!isRecord(input)) return false;
    return typeof input.id === 'string' && typeof input.type === 'string';
}

function normalizeQuestion(input: unknown): Question | null {
    if (!isQuestionInput(input)) return null;
    const base = {
        id: input.id,
        required: input.required === true,
        label: text(input.label),
        content: optionalText(input.content),
    };

    switch (input.type) {
        case 'text':
            // Older forms stored the placeholder in `content`
            return { ...base, type: 'text', placeholder: optionalText(input.placeholder) ?? optionalText(input.content) };
        case 'checkbox':
            return { ...base, type: 'checkbox', options: normalizeOptions(input.options) };
        case 'radio':
            return { ...base, type: 'radio', options: normalizeOptions(input.options) };
        case 'dropdown':
            return { ...base, type: 'dropdown', options: normalizeOptions(input.options) };
        case 'markdown':
            return { ...base, type: 'markdown', content: text(input.content) };
        case 'yes-no':
            return { ...base, type: 'yes-no' };
        default:
            console.warn(`Skipping consent form question with unknown type "${input.type}"`);
            return null;
    }
}

function normalizeSection(input: unknown): ConsentFormSection | null {
    if (!isRecord(input) || typeof input.id !== 'string') return null;
    const questions = Array.isArray(input.questions) ? input.questions : [];
    return {
        id: input.id,
        title: text(input.title),
        questions: questions.map(normalizeQuestion).filter((q): q is Question => q !== null),
    };
}

/**
 * Turns a stored form into a ConsentForm. Questions of an unknown type are dropped
 * instead of failing, so one odd question can't block a booking.
 */
export function normalizeConsentForm(raw: unknown): ConsentForm {
    const input = isRecord(raw) ? raw : {};
    const sections = Array.isArray(input.sections) ? input.sections : [];
    return {
        id: text(input.id),
        title: text(input.title),
        serviceIds: stringArray(input.serviceIds),
        isActive: input.isActive !== false,
        version: typeof input.version === 'number' ? input.version : 1,
        content: optionalText(input.content),
        sections: sections.map(normalizeSection).filter((section): section is ConsentFormSection => section !== null),
    };
}

function hasValue(value: ConsentAnswerValue | undefined): boolean {
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'string') return value.trim() !== '';
    return value === true;
}

/** True when every required question is answered (markdown blocks are never "answered") */
export function isConsentFormComplete(form: ConsentForm, values: ConsentFormValues = {}): boolean {
    if (form.content) return values.agreed?.value === true;

    return form.sections.every(section =>
        section.questions.every(q => q.type === 'markdown' || !q.required || hasValue(values[q.id]?.value))
    );
}

function optionLabel(q: Question, id: string): string {
    const options = 'options' in q ? q.options : [];
    return options.find(o => o.id === id)?.label ?? id;
}

function checkboxAnswer(q: Question, value: ConsentAnswerValue): string {
    return Array.isArray(value) ? value.map(id => optionLabel(q, id)).join(', ') : '';
}

function choiceAnswer(q: Question, value: ConsentAnswerValue): string {
    return typeof value === 'string' ? optionLabel(q, value) : '';
}

function yesNoAnswer(value: ConsentAnswerValue): string {
    if (value === 'yes') return 'Yes';
    if (value === 'no') return 'No';
    return '';
}

function formatAnswer(q: Question, value: ConsentAnswerValue | undefined): string {
    if (value === undefined) return '';
    switch (q.type) {
        case 'checkbox':
            return checkboxAnswer(q, value);
        case 'radio':
        case 'dropdown':
            return choiceAnswer(q, value);
        case 'yes-no':
            return yesNoAnswer(value);
        case 'text':
            return typeof value === 'string' ? value : '';
        case 'markdown':
            return '';
    }
}

/** Question/answer pairs in readable form (option labels, not IDs) for storing or emailing */
export function formatConsentAnswers(form: ConsentForm, values: ConsentFormValues = {}): ConsentAnswer[] {
    const now = new Date().toISOString();

    if (form.content) {
        return [{
            questionId: 'agreed',
            question: 'I agree to the terms above',
            answer: values.agreed?.value === true ? 'Yes' : 'No',
            timestamp: values.agreed?.timestamp ?? now,
        }];
    }

    return form.sections.flatMap(section =>
        section.questions
            .filter(q => q.type !== 'markdown')
            .map(q => ({
                questionId: q.id,
                question: q.label,
                answer: formatAnswer(q, values[q.id]?.value),
                timestamp: values[q.id]?.timestamp ?? now,
            }))
    );
}
