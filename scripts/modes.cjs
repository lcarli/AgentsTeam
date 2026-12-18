'use strict';

const elevated = ['financial', 'permissions', 'sensitive', 'migration', 'impact'];
const simple = ['clear', 'low', 'reversible', 'testable'];

// Compare structured assessments, not keywords in a user's prompt.
function classify(facts) {
  const clarify = facts.includes('uncertain');
  const risk = elevated.find(tag => facts.includes(tag));
  if (risk) return { suggested: 'enterprise', reason: risk, clarify };
  if (clarify) return { suggested: 'standard', reason: 'uncertain', clarify };
  const other = facts.find(tag => !simple.includes(tag));
  if (other || !simple.every(tag => facts.includes(tag))) {
    const reason = ['dependency', 'approval'].includes(other) ? other : 'insufficient low-risk evidence';
    return { suggested: 'standard', reason, clarify };
  }
  return { suggested: 'express', reason: 'clear, low, reversible, testable', clarify };
}

function observeMode(note) {
  const match = /^risk=([a-z]+(?:,[a-z]+)*); suggested=(express|standard|enterprise); /.exec(note);
  if (!match) return null;
  const result = classify(match[1].split(','));
  return { ...result, matches: result.suggested === match[2], applied: 'standard' };
}

module.exports = { classify, observeMode };
