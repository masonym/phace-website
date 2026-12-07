import { remarkLineBreaks } from '@/lib/utils/markdownLineBreaks'

describe('remarkLineBreaks', () => {
  it('turns single newlines inside a paragraph into breaks, even when nested', () => {
    const tree = {
      type: 'root',
      children: [{
        type: 'paragraph',
        children: [
          { type: 'text', value: 'Under 18\nPregnancy\n' },
          { type: 'strong', children: [{ type: 'text', value: 'No\nalcohol' }] },
        ],
      }],
    }
    remarkLineBreaks()(tree)
    const [text1, br1, text2, br2, text3, strong] = (tree.children[0] as any).children
    expect([text1.value, br1.type, text2.value, br2.type, text3.value]).toEqual(['Under 18', 'break', 'Pregnancy', 'break', ''])
    expect(strong.children.map((n: any) => n.type)).toEqual(['text', 'break', 'text'])
  })

  it('leaves text without newlines alone', () => {
    const tree = { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', value: 'One line' }] }] }
    remarkLineBreaks()(tree)
    expect(tree.children[0]?.children).toEqual([{ type: 'text', value: 'One line' }])
  })
})
