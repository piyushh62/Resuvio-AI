// A literal comparison, not a prediction of a hiring decision.
const ignored = new Set('the a an and or to in for of with from you your we our are as that will be have on is at by work this experience years skills ability required team using strong looking must can has should about role'.split(' '));

function words(text: string) {
  return text.toLowerCase().match(/[\p{L}\p{N}]+(?:[.-][\p{L}\p{N}]+)*(?:\+\+|#)?/gu) ?? [];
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
