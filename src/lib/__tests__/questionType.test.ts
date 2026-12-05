import { changeQuestionType } from '@/lib/utils/questionType'
import type { Question } from '@/types/consentForm'

const consentText = 'Long consent text\n\nI have read this form.'

describe('changeQuestionType', () => {
  it('turns a text question into a checkbox keeping its id, text and required flag', () => {
    const q: Question = { id: 'q1', type: 'text', label: consentText, required: true, placeholder: 'Enter your answer' }
    const changed = changeQuestionType(q, 'checkbox')
    expect(changed).toMatchObject({ id: 'q1', type: 'checkbox', label: consentText, required: true })
    expect(changed.type === 'checkbox' && changed.options).toHaveLength(1)
    expect('placeholder' in changed).toBe(false)
  })

  it('keeps options when moving between checkbox, radio and dropdown', () => {
    const options = [{ id: 'a', label: 'Face' }, { id: 'b', label: 'Neck' }]
    const q: Question = { id: 'q2', type: 'checkbox', label: 'Areas', required: false, options }
    for (const type of ['radio', 'dropdown'] as const) {
      const changed = changeQuestionType(q, type)
      expect(changed.type === type && changed.options).toEqual(options)
    }
  })

  it('carries the text clients read into and out of a text block', () => {
    const block: Question = { id: 'q3', type: 'markdown', label: 'Intro', required: false, content: consentText }
    expect(changeQuestionType(block, 'yes-no')).toEqual({ id: 'q3', type: 'yes-no', label: consentText, required: false })

    const yesNo: Question = { id: 'q4', type: 'yes-no', label: 'Pregnant?', required: true }
    expect(changeQuestionType(yesNo, 'markdown')).toEqual({ id: 'q4', type: 'markdown', label: 'Pregnant?', required: false, content: 'Pregnant?' })
  })

  it('returns the same question when the type does not change', () => {
    const q: Question = { id: 'q5', type: 'yes-no', label: 'Ok?', required: true }
    expect(changeQuestionType(q, 'yes-no')).toBe(q)
  })
})
