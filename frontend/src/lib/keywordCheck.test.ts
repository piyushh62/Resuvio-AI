import { expect, it } from 'vitest';
import { keywordCheck } from './keywordCheck';

it('compares whole words without duplicating requirements', () => {
  expect(keywordCheck('React, React and Java', 'REACT JavaScript')).toEqual({
    matched: ['react'], missing: ['java'],
  });
});
it('keeps punctuation in technology names', () => {
  expect(keywordCheck('Node.js C++ C#', 'Node.js and C#')).toEqual({
    matched: ['node.js', 'c#'], missing: ['c++'],
  });
});
it('ignores empty or filler text', () => {
  expect(keywordCheck('with 3 years of experience', '')).toEqual({ matched: [], missing: [] });
});
