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

function observeMode(note, config = {}, constraints = []) {
  if (typeof note !== 'string') return null;
  const match = /^risk=([a-z]+(?:,[a-z]+)*); suggested=(express|standard|enterprise); /.exec(note);
  if (!match) return null;
  const facts = new Set(match[1].split(','));
  if (config.experimentalModes && Array.isArray(constraints)) {
    for (const tag of [...elevated, 'uncertain', 'dependency', 'approval']) {
      if (constraints.includes(`risk: ${tag}`)) facts.add(tag);
    }
  }
  const result = classify([...facts]);
  const measured = { ...result, matches: result.suggested === match[2], applied: 'standard' };
  if (!config.experimentalModes) return measured;
  if (config.mode === 'enterprise' || result.suggested === 'enterprise') measured.applied = 'enterprise';
  else if (['auto', 'express'].includes(config.mode)) measured.applied = result.suggested;
  const declared = /^applied=(express|standard|enterprise); (reopened; )?\S/.exec(note.slice(match[0].length));
  return { ...measured, facts: [...facts].sort().join(','), reopened: !!declared?.[2],
    matches: measured.matches && measured.applied === declared?.[1] };
}

function routingError(order, config) {
  const mode = observeMode(order.dispatch_note, config, order.constraints);
  if (!mode) return 'Assess risk before experimental dispatch.';
  if (mode.clarify) return 'Hold the affected work and clarify the material uncertainty.';
  if (!mode.matches) return `Reassess dispatch_note: expected suggested=${mode.suggested}; applied=${mode.applied}; and the reason.`;
  if (mode.applied === 'enterprise') {
    const inputs = order.workstreams.find(w => w?.wo_id === order.wo_id)?.inputs;
    for (const field of ['review', 'trace', 'recovery']) {
      if (!Array.isArray(inputs) || !inputs.some(s => typeof s === 'string' && s.startsWith(`${field}: `) && s.slice(field.length + 2).trim())) {
        return `Enterprise requires a ${field}: entry in the selected inputs.`;
      }
    }
  }
  return null;
}

module.exports = { classify, observeMode, routingError };
