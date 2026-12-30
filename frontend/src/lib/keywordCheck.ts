// A literal comparison, not a prediction of a hiring decision.
const ignored = new Set('the a an and or to in for of with from you your we our are as that will be have on is at by work this experience years skills ability required team using strong looking must can has should about role'.split(' '));

const token = /[\p{L}\p{N}]+(?:[.-][\p{L}\p{N}]+)*(?:\+\+|#)?/gu;

function words(text: string) {
  return Array.from(text.matchAll(token), match => match[0].toLowerCase());
}

// Use offsets in the original string so casing and punctuation survive highlighting.
export function keywordLines(text: string, term: string) {
  const lines = [];
  const target = term.toLowerCase();
  for (const [index, line] of text.split(/\r\n?|\n/).entries()) {
    for (const match of line.matchAll(token)) {
      if (match[0].toLowerCase() !== target) continue;
      const start = match.index;
      const end = start + match[0].length;
      lines.push({
        number: index + 1,
        before: (start > 90 ? '…' : '') + line.slice(Math.max(0, start - 90), start),
        match: match[0],
        after: line.slice(end, end + 90) + (end + 90 < line.length ? '…' : ''),
      });
      break;
    }
    if (lines.length === 3) break;
  }
  return lines;
}

export function keywordCheck(description: string, resume: string) {
  const keywords = [...new Set(words(description).filter(word =>
    word.length > 1 && !ignored.has(word) && !/^\d+$/.test(word)
  ))];
  const present = new Set(words(resume));
  return {
    matched: keywords.filter(word => present.has(word)),
    missing: keywords.filter(word => !present.has(word)),
  };
}
