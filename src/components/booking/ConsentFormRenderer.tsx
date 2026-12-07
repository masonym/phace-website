import { useState } from 'react';
import FormMarkdown from './FormMarkdown';
import type { ConsentForm, Question } from '@/types/consentForm';
import type { ConsentAnswerValue, ConsentFormValues } from '@/lib/utils/consentForms';

function OptionalMarkdown({ content }: { content?: string }) {
  if (!content) return null;
  return (
    <div className="prose prose-sm max-w-none mb-2">
      <FormMarkdown>{content}</FormMarkdown>
    </div>
  );
}

interface ConsentFormRendererProps {
  form: ConsentForm;
  onChange: (responses: ConsentFormValues) => void;
  responses?: ConsentFormValues;
}

export default function ConsentFormRenderer({ form, onChange, responses = {} }: ConsentFormRendererProps) {
  const [formResponses, setFormResponses] = useState<ConsentFormValues>(responses);

  const handleChange = (questionId: string, value: ConsentAnswerValue) => {
    const newResponses = { 
      ...formResponses, 
      [questionId]: {
        value,
        timestamp: new Date().toISOString()
      }
    };
    setFormResponses(newResponses);
    onChange(newResponses);
  };

  const stringValue = (questionId: string) => {
    const value = formResponses[questionId]?.value;
    return typeof value === 'string' ? value : '';
  };
  const checkboxValues = (questionId: string) => {
    const value = formResponses[questionId]?.value;
    return Array.isArray(value) ? value : [];
  };

  const renderQuestion = (question: Question) => {
    switch (question.type) {
      case 'text':
        return (
          <div>
            <OptionalMarkdown content={question.content} />
            <input
              type="text"
              value={stringValue(question.id)}
              onChange={(e) => handleChange(question.id, e.target.value)}
              placeholder={question.placeholder}
              required={question.required}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
        );

      case 'checkbox':
        return (
          <div className="space-y-2">
            <OptionalMarkdown content={question.content} />
            {question.options.map(option => (
              <label key={option.id} className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={checkboxValues(question.id).includes(option.id)}
                  onChange={(e) => {
                    const currentValues = checkboxValues(question.id);
                    const newValues = e.target.checked
                      ? [...currentValues, option.id]
                      : currentValues.filter(id => id !== option.id);
                    handleChange(question.id, newValues);
                  }}
                  required={question.required && checkboxValues(question.id).length === 0}
                  className="h-4 w-4 text-accent focus:ring-accent border-gray-300 rounded"
                />
                <span className="text-gray-700 prose prose-sm max-w-none">
                  <FormMarkdown>{option.label}</FormMarkdown>
                </span>
              </label>
            ))}
          </div>
        );

      case 'radio':
        return (
          <div className="space-y-2">
            <OptionalMarkdown content={question.content} />
            {question.options.map(option => (
              <label key={option.id} className="flex items-center space-x-2">
                <input
                  type="radio"
                  name={question.id}
                  value={option.id}
                  checked={formResponses[question.id]?.value === option.id}
                  onChange={(e) => handleChange(question.id, e.target.value)}
                  required={question.required}
                  className="h-4 w-4 text-accent focus:ring-accent border-gray-300"
                />
                <span className="text-gray-700 prose prose-sm max-w-none">
                  <FormMarkdown>{option.label}</FormMarkdown>
                </span>
              </label>
            ))}
          </div>
        );

      case 'dropdown':
        return (
          <div>
            <OptionalMarkdown content={question.content} />
            <select
              value={stringValue(question.id)}
              onChange={(e) => handleChange(question.id, e.target.value)}
              required={question.required}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="">Select an option</option>
              {question.options.map(option => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        );

      case 'yes-no':
        return (
          <div>
            <OptionalMarkdown content={question.content} />
            <div className="flex space-x-4">
              <label className="flex items-center space-x-2">
                <input
                  type="radio"
                  name={question.id}
                  value="yes"
                  checked={formResponses[question.id]?.value === 'yes'}
                  onChange={() => handleChange(question.id, 'yes')}
                  required={question.required}
                  className="h-4 w-4 text-accent focus:ring-accent border-gray-300"
                />
                <span className="text-gray-700 prose prose-sm max-w-none">
                  <FormMarkdown>Yes</FormMarkdown>
                </span>
              </label>
              <label className="flex items-center space-x-2">
                <input
                  type="radio"
                  name={question.id}
                  value="no"
                  checked={formResponses[question.id]?.value === 'no'}
                  onChange={() => handleChange(question.id, 'no')}
                  required={question.required}
                  className="h-4 w-4 text-accent focus:ring-accent border-gray-300"
                />
                <span className="text-gray-700 prose prose-sm max-w-none">
                  <FormMarkdown>No</FormMarkdown>
                </span>
              </label>
            </div>
          </div>
        );

      case 'markdown':
        return (
          <div className="prose prose-sm max-w-none">
            <FormMarkdown>{question.content}</FormMarkdown>
          </div>
        );

      default:
        return null;
    }
  };

  // Handle legacy markdown-only forms
  if (form.content) {
    return (
      <div className="space-y-4">
        <div className="prose prose-sm max-w-none">
          <FormMarkdown>{form.content}</FormMarkdown>
        </div>
        <label className="flex items-center space-x-2">
          <input
            type="checkbox"
            checked={formResponses.agreed?.value === true}
            onChange={(e) => handleChange('agreed', e.target.checked)}
            required
            className="h-4 w-4 text-accent focus:ring-accent border-gray-300 rounded"
          />
          <span className="text-gray-700 prose prose-sm max-w-none">
            <FormMarkdown>I have read and agree to the above terms</FormMarkdown>
          </span>
        </label>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {form.sections.map(section => (
        <div key={section.id} className="space-y-4">
          <h3 className="text-lg font-semibold">{section.title}</h3>
          <div className="space-y-6">
            {section.questions.map(question => (
              <div key={question.id} className="space-y-2">
                {question.type !== 'markdown' && (
                  <div className="flex items-baseline">
                    {question.label && question.label.trim() !== '' && (
                      <label className="block text-sm font-medium text-gray-700 prose prose-sm max-w-none">
                        <FormMarkdown>{question.label}</FormMarkdown>
                      </label>
                    )}
                    {question.required && <span className="text-red-500 ml-1">*</span>}
                  </div>
                )}
                {renderQuestion(question)}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
