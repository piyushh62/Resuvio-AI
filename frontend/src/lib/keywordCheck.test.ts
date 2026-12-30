import { expect, it } from 'vitest';
import { keywordCheck, keywordLines } from './keywordCheck';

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

it('finds exact terms and preserves original spelling and line numbers', () => {
  expect(keywordLines('ReactNative\r\n\r\nBuilt with ReAcT.', 'react')).toEqual([
    { number: 3, before: 'Built with ', match: 'ReAcT', after: '.' },
  ]);
});

it('keeps one excerpt per line and stops after three matching lines', () => {
  expect(keywordLines('C++ C++\nC#\nC++\nC++\nC++', 'c++').map(line => line.number)).toEqual([1, 3, 4]);
  expect(keywordLines('NodeXjs, NODE.js', 'node.js')[0].match).toBe('NODE.js');
});

it('clips long paragraphs around the term and ignores absent terms', () => {
  const [line] = keywordLines('a '.repeat(100) + 'SQL' + ' b'.repeat(100), 'sql');
  expect(line.before).toHaveLength(91);
  expect(line.after).toHaveLength(91);
  expect(keywordLines('PostgreSQL', 'SQL')).toEqual([]);
});
