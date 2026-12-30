// Flag numeric differences for human review. Matching numbers do not prove a claim.
function numbers(text: string) {
  return new Set((text.match(/(?:[₹$€£]\s*)?\d+(?:[,.]\d+)*(?:\s*(?:%|x\b|×|[kmb]\b))?/gi) ?? [])
    .map(value => value.replace(/\s/g, '').toLowerCase()));
}

export function addedNumbers(original: string, draft: string) {
  const existing = numbers(original);
  return [...numbers(draft)].filter(value => !existing.has(value));
}
