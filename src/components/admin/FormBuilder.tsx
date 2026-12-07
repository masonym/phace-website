import { useState, useEffect } from 'react';
import { v4 as uuidv4 } from 'uuid';
import AutoGrowTextarea from './AutoGrowTextarea';
import FormMarkdown from '@/components/booking/FormMarkdown';
import { QUESTION_TYPE_LABELS, changeQuestionType, visibleText } from '@/lib/utils/questionType';
import type {
  ConsentForm,
  ConsentFormSection,
  Question,
  TextQuestion,
  CheckboxQuestion,
  RadioQuestion,
  MarkdownQuestion,
  DropdownQuestion,
  YesNoQuestion,
} from '@/types/consentForm';

const QUESTION_TYPES = Object.keys(QUESTION_TYPE_LABELS) as Question['type'][];

interface FormBuilderProps {
  initialData?: ConsentForm;
  /** Called with the latest sections after every edit, so the parent form always saves what's on screen */
  onChange: (sections: ConsentFormSection[]) => void;
}

export default function FormBuilder({ initialData, onChange }: FormBuilderProps) {
  const [sections, setSections] = useState<ConsentFormSection[]>(
    initialData?.sections || []
  );
  // Questions showing their formatted text in place of the text box
  const [previewing, setPreviewing] = useState<Set<string>>(new Set());

  useEffect(() => {
    onChange(sections);
    // onChange is a new function on every parent render; only report actual edits
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections]);

  const addSection = () => {
    setSections([
      ...sections,
      {
        id: uuidv4(),
        title: 'New Section',
        questions: [],
      },
    ]);
  };

  const addQuestion = (sectionId: string, type: Question['type']) => {
    setSections(sections.map(section => {
      if (section.id !== sectionId) return section;

      let newQuestion;
      switch (type) {
        case 'text':
          newQuestion = {
            id: uuidv4(),
            type: 'text' as const,
            label: 'New Text Question',
            required: false,
            placeholder: 'Enter your answer',
          } as TextQuestion;
          break;
        case 'checkbox':
          newQuestion = {
            id: uuidv4(),
            type: 'checkbox' as const,
            label: 'New Checkbox Question',
            required: false,
            options: [{ id: uuidv4(), label: 'Option 1' }],
          } as CheckboxQuestion;
          break;
        case 'radio':
          newQuestion = {
            id: uuidv4(),
            type: 'radio' as const,
            label: 'New Radio Question',
            required: false,
            options: [{ id: uuidv4(), label: 'Option 1' }],
          } as RadioQuestion;
          break;
        case 'markdown':
          newQuestion = {
            id: uuidv4(),
            type: 'markdown' as const,
            label: 'New Markdown Content',
            required: false,
            content: '',
          } as MarkdownQuestion;
          break;
        case 'dropdown':
          newQuestion = {
            id: uuidv4(),
            type: 'dropdown' as const,
            label: 'New Dropdown Question',
            required: false,
            options: [
              { id: uuidv4(), label: 'Option 1' },
              { id: uuidv4(), label: 'Option 2' },
              { id: uuidv4(), label: 'Option 3' }
            ],
          } as DropdownQuestion;
          break;
        case 'yes-no':
          newQuestion = {
            id: uuidv4(),
            type: 'yes-no' as const,
            label: 'New Yes/No Question',
            required: false,
          } as YesNoQuestion;
          break;
        default:
          return section;
      }

      return {
        ...section,
        questions: [...section.questions, newQuestion],
      };
    }));
  };

  const updateQuestion = (sectionId: string, questionId: string, updates: Partial<Question>) => {
    setSections(prev => prev.map(section => section.id !== sectionId ? section : {
      ...section,
      questions: section.questions.map(q => q.id === questionId ? ({ ...q, ...updates } as Question) : q),
    }));
  };

  const setQuestionType = (sectionId: string, questionId: string, type: Question['type']) => {
    setSections(prev => prev.map(section => section.id !== sectionId ? section : {
      ...section,
      questions: section.questions.map(q => q.id === questionId ? changeQuestionType(q, type) : q),
    }));
  };

  const togglePreview = (questionId: string) => {
    setPreviewing(prev => {
      const next = new Set(prev);
      if (!next.delete(questionId)) next.add(questionId);
      return next;
    });
  };

  const addOption = (sectionId: string, questionId: string) => {
    setSections(sections.map(section => {
      if (section.id !== sectionId) return section;
      return {
        ...section,
        questions: section.questions.map(question => {
          if (question.id !== questionId) return question;
          if (question.type !== 'checkbox' && question.type !== 'radio' && question.type !== 'dropdown') return question;
          return {
            ...question,
            options: [...question.options, { id: uuidv4(), label: `Option ${question.options.length + 1}` }],
          };
        }),
      };
    }));
  };

  const deleteQuestion = (sectionId: string, questionId: string) => {
    setSections(sections.map(section => {
      if (section.id !== sectionId) return section;
      return {
        ...section,
        questions: section.questions.filter(question => question.id !== questionId),
      };
    }));
  };

  const deleteSection = (sectionId: string) => {
    setSections(sections.filter(section => section.id !== sectionId));
  };

  return (
    <div className="space-y-6 overflow-visible">
      {sections.map(section => (
        <div key={section.id} className="border rounded-lg p-4 space-y-4 bg-white">
          <div className="flex justify-between items-center">
            <input
              type="text"
              value={section.title}
              onChange={(e) => {
                setSections(sections.map(s => 
                  s.id === section.id ? { ...s, title: e.target.value } : s
                ));
              }}
              className="text-lg font-semibold w-full mr-2"
            />
            <button
              type="button"
              onClick={() => deleteSection(section.id)}
              className="text-red-500 hover:text-red-700"
            >
              Delete Section
            </button>
          </div>
          
          <div className="space-y-4">
            {section.questions.map(question => (
              <div key={question.id} className="border-l-4 pl-4 space-y-2">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={question.type}
                      onChange={(e) => setQuestionType(section.id, question.id, e.target.value as Question['type'])}
                      className="text-sm border rounded p-1"
                      aria-label="Question type"
                    >
                      {QUESTION_TYPES.map(type => (
                        <option key={type} value={type}>{QUESTION_TYPE_LABELS[type]}</option>
                      ))}
                    </select>
                    <div className="ml-auto flex items-center gap-3">
                      <div className="flex rounded border text-xs overflow-hidden" role="group" aria-label="Write or preview">
                        {(['Write', 'Preview'] as const).map(mode => {
                          const active = (mode === 'Preview') === previewing.has(question.id);
                          return (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => !active && togglePreview(question.id)}
                              aria-pressed={active}
                              className={`px-2 py-1 ${active ? 'bg-accent text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
                            >
                              {mode}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteQuestion(section.id, question.id)}
                        className="text-red-500 hover:text-red-700"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  <label className="block text-sm font-medium text-gray-700">
                    {question.type === 'markdown' ? 'Text shown to clients:' : 'Question text:'}
                  </label>
                  {previewing.has(question.id) ? (
                    <div className="border rounded p-3 text-sm text-gray-700 bg-gray-50 max-h-[60vh] overflow-y-auto">
                      {visibleText(question).trim()
                        ? <FormMarkdown>{visibleText(question)}</FormMarkdown>
                        : <span className="text-gray-400 italic">Nothing written yet</span>}
                    </div>
                  ) : (
                    <AutoGrowTextarea
                      value={question.type === 'markdown' ? question.content : question.label}
                      onChange={(e) => updateQuestion(section.id, question.id,
                        question.type === 'markdown' ? { content: e.target.value } : { label: e.target.value })}
                      className="w-full border rounded p-2 text-sm"
                      placeholder="Enter the text here..."
                    />
                  )}
                  <p className="text-xs text-gray-500">Leave a blank line between paragraphs. Lines typed one under another stay on their own lines.</p>
                </div>
                
                {question.type === 'text' && (
                  <div className="space-y-2">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Placeholder:</label>
                      <input
                        type="text"
                        placeholder="Placeholder text"
                        onChange={(e) => updateQuestion(section.id, question.id, { placeholder: e.target.value })}
                        className="w-full border p-2 text-gray-500 italic"
                        value={(question as TextQuestion).placeholder || ''}
                      />
                    </div>
                  </div>
                )}
                
                {(question.type === 'checkbox' || question.type === 'radio') && (
                  <div className="space-y-2">
                    {(question as CheckboxQuestion | RadioQuestion).options.map(option => (
                      <div key={option.id} className="flex items-center">
                        <input
                          type={question.type}
                          disabled
                          className="mr-2"
                        />
                        <input
                          type="text"
                          value={option.label}
                          onChange={(e) => {
                            const updatedOptions = (question as CheckboxQuestion | RadioQuestion).options.map(opt =>
                              opt.id === option.id ? { ...opt, label: e.target.value } : opt
                            );
                            updateQuestion(section.id, question.id, { options: updatedOptions });
                          }}
                          className="w-full"
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => addOption(section.id, question.id)}
                      className="text-sm text-accent hover:text-accent-dark"
                    >
                      + Add Option
                    </button>
                  </div>
                )}
                
                {question.type === 'dropdown' && (
                  <div className="space-y-2">
                    <select className="w-full p-2 border rounded" disabled>
                      <option>Select an option...</option>
                      {(question as any).options?.map((option: any) => (
                        <option key={option.id}>{option.label}</option>
                      ))}
                    </select>
                    <div className="mt-2">
                      <p className="text-sm font-medium mb-1">Options:</p>
                      {(question as any).options?.map((option: any) => (
                        <div key={option.id} className="flex items-center mb-1">
                          <input
                            type="text"
                            value={option.label}
                            onChange={(e) => {
                              const updatedOptions = (question as any).options.map((opt: any) =>
                                opt.id === option.id ? { ...opt, label: e.target.value } : opt
                              );
                              updateQuestion(section.id, question.id, { options: updatedOptions });
                            }}
                            className="w-full"
                          />
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => addOption(section.id, question.id)}
                        className="text-sm text-accent hover:text-accent-dark mt-1"
                      >
                        + Add Option
                      </button>
                    </div>
                  </div>
                )}
                
                {question.type === 'yes-no' && (
                  <div className="space-y-2">
                    <div className="flex items-center space-x-4 mt-2">
                      <div className="flex items-center">
                        <input type="radio" disabled className="mr-1" />
                        <span>Yes</span>
                      </div>
                      <div className="flex items-center">
                        <input type="radio" disabled className="mr-1" />
                        <span>No</span>
                      </div>
                    </div>
                  </div>
                )}
                
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    checked={question.required}
                    onChange={(e) => updateQuestion(section.id, question.id, { required: e.target.checked })}
                  />
                  <span className="text-sm">Required</span>
                </div>
              </div>
            ))}
          </div>
          
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {QUESTION_TYPES.map(type => (
              <button
                key={type}
                type="button"
                onClick={() => addQuestion(section.id, type)}
                className="text-sm text-accent hover:text-accent-dark"
              >
                + {QUESTION_TYPE_LABELS[type]}
              </button>
            ))}
          </div>
        </div>
      ))}
      
      <button
        type="button"
        onClick={addSection}
        className="w-full py-2 border-2 border-dashed border-gray-300 text-gray-500 hover:border-accent hover:text-accent rounded-lg bg-white"
      >
        + Add Section
      </button>
    </div>
  );
}
