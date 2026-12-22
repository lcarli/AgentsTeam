'use strict';

const { PREFIX, resolveAgent } = require('./roster.cjs');
const { handoff, referenceIds, redactReferences } = require('./handoff.cjs');
const { observeMode, routingError } = require('./modes.cjs');

const MAX_SCAN = 64 * 1024;
const MAX_DETAIL_ITEMS = 16;
const MAX_DETAIL_TEXT = 1000;
const CRITIQUE_REPORT = 'socrates.report.v1';
const COORDINATOR_REPORT = 'rafael.work-order.v1';
const COORDINATOR = 'rafael';
const MAX_PLAN_TASKS = 40;
const MAX_TASK_ID = 40;
const WO_ID = /^WO-[1-9]\d{0,11}$/;
const ACTIVITY_ID = /^\d{8}-[a-zA-Z0-9_-]{1,80}$/;
const LEADS = new Set(['bruno', 'sofia', 'marina', 'victor']);
const CONTACTS = new Set([...LEADS, 'olivia', 'alexandre', 'tomas']);
const ASK_TOOL = /^(ask_user|askuser|vscode_askquestions|askquestions)$/i;
const TASK_TOOL = /^(task|agent|runsubagent)$/i;
const BLOCKED_STATUS = /block|reject|fail|error|unavailable|denied|refused/i;
const DELIVERED = new Set(['completed', 'proposal_ready', 'applied', 'verified', 'evaluation_complete']);

function primaryResponse(event, payload, roster, aliases, config) {
  if (event === 'preToolUse') {
    const reason = assignmentError(payload, roster, aliases, config);
    if (reason) return { response: { permissionDecision: 'deny', permissionDecisionReason: `AgentsTeam: ${reason}` } };
  }
  if (event === 'subagentStop') {
    const id = resolveAgent(payload.agentName || payload.agentType, roster, aliases, payload.agentDescription);
    const final = finalReport(payload.response);
    const transfer = handoff(payload, id, final);
    return { final, transfer, response: transfer && { modifiedResponse: transfer.response } };
  }
  return {};
}

function displayName(name, aliases) {
  if (typeof name !== 'string') return name;
  if (aliases.has(name)) return aliases.get(name);
  if (name.toLowerCase().startsWith(PREFIX)) return name.slice(PREFIX.length);
  return /^vscode-agent-[0-9a-f]{40}$/.test(name) ? `custom agent ${name.slice(13, 21)}` : name;
}

function clip(value, max) {
  if (value === undefined || value === null) return null;
  const text = redactReferences(String(typeof value === 'string' ? value : JSON.stringify(value))).replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

// Only tagged, finished checks are eligible. No commands, paths, free text or
// subprocess output go to disk, and a successful tool call is not an exit code.
function verificationRun(p) {
  if (typeof p.toolArgs?.description !== 'string') return null;
  const match = /^ATLAS verify (WO-[1-9]\d{0,11}) (suite|cases|identity)$/.exec(p.toolArgs?.description);
  if (!match) return null;
  const result = p.toolResult;
  const text = typeof result?.textResultForLlm === 'string' ? result.textResultForLlm : '';
  const footer = /<shellId: [\w.-]+ completed with exit code (-?\d+)>[\r\n]*$/.exec(text);
  const exit = result?.structuredContent?.exitCode ?? (footer && Number(footer[1]));
  if (!Number.isSafeInteger(exit) || (footer && exit !== Number(footer[1]))) return null;
  const run = { wo: match[1], stage: match[2], exit };
  if (run.stage === 'identity') {
    const [identity, extra] = text.matchAll(/^ATLAS identity ([1-9]\d{0,6}) ([0-9a-f]{64})$/gim);
    if (identity && !extra) Object.assign(run, { count: Number(identity[1]), sha256: identity[2].toLowerCase() });
  } else {
    const [counts, extra] = text.matchAll(/^ATLAS result (\d{1,9})\/([1-9]\d{0,8})$/gm);
    if (counts && !extra && Number(counts[1]) <= Number(counts[2])) Object.assign(run, { passed: Number(counts[1]), total: Number(counts[2]) });
  }
  const markers = [...text.matchAll(/^ATLAS inventory ([0-9a-f]{64}) ([0-9a-f]{64}) (stable|changed)$/gm)];
  if (markers.length) {
    const [,before,after,state]=markers[0];
    run.inventory = {before,after,stable:markers.length===1 && state==='stable' && before===after};
  }
  const rows = require('./integrity.cjs').cases(text);
  if (rows.length) run.cases = rows;
  return run;
}

// Copilot prepends the contract (including example WOs) and memory here.
// The scan limit applies to the assignment, not the injected context.
function childAssignment(prompt) {
  if (typeof prompt !== 'string') return null;
  let body = prompt.trimStart();
  for (;;) {
    const tag = /^<(agentsteam-(?:contract|memory|settings))\b/.exec(body)?.[1];
    if (!tag) break;
    const end = `</${tag}>`;
    const pos = body.indexOf(end);
    if (pos < 0) return null;
    body = body.slice(pos + end.length).trimStart();
  }
  if (!/^(?:Rafael work order to [\w-]+\.|(?:Bruno|Sofia|Victor|Marina) task to [\w-]+\.|\{|```json)/.test(body)) return null;
  const obj = findJsonObjects(body.slice(0, MAX_SCAN))[0];
  return /^(?:rafael\.work-order|(?:bruno|sofia|victor|marina)\.task)\.v1$/.test(obj?.version) ? obj : null;
}

function extract(event, p, aliases, final, execution, config) {
  const base = {
    ev: event,
    ts: Number(p.timestamp) || Date.now(),
    sid: p.sessionId || null,
    aid: p.agentId || null,
    atype: p.agentType || null,
    paid: p.parentAgentId || null,
    tp: p.transcriptPath || null,
  };
  switch (event) {
    case 'sessionStart':
      return { ...base, source: clip(p.source, 40), prompt: clip(p.initialPrompt, 300) };
    case 'userPromptSubmitted': {
      if (!base.aid) return { ...base, prompt: clip(p.prompt, 300) };
      // A child start may lack a call ID. Keep only its assignment ID, not the prompt.
      const obj = childAssignment(p.prompt);
      const order = obj?.wo_id || obj?.task_id;
      if (!WO_ID.test(order)) return base;
      const activity = ACTIVITY_ID.test(obj.activity_id) ? obj.activity_id : undefined;
      return { ...base, order, activity };
    }
    case 'preToolUse':
    case 'postToolUse':
    case 'postToolUseFailure': {
      const tool = String(p.toolName || '');
      const args = p.toolArgs && typeof p.toolArgs === 'object' ? p.toolArgs : {};
      const rec = { ...base, tool, tcid: p.toolCallId || null };
      if (execution) return { ...rec, aid: rec.aid || rec.sid, kind: 'execution', execution };
      if (TASK_TOOL.test(tool)) {
        rec.kind = 'task';
        rec.callee = clip(args.agent_type || args.agentName || args.name, 60);
        if (event === 'preToolUse') {
          if (args.mode === 'background') rec.background = true;
          rec.desc = clip(args.description, 160);
          if (typeof args.prompt === 'string') rec.assignmentBytes = Buffer.byteLength(args.prompt);
          rec.wo = parseWorkOrder(args.prompt, displayName(rec.callee, aliases), config);
        }
      } else if (tool === 'read_agent') {
        rec.kind = 'collect';
        rec.handle = detailText(args.agent_id, 100);
      } else if (ASK_TOOL.test(tool)) {
        rec.kind = 'ask';
        if (event === 'preToolUse') rec.q = clip(args.message || args.question || args.prompt || args.questions, 300);
      } else {
        return null;
      }
      if (event === 'postToolUse' || event === 'postToolUseFailure') {
        const result = p.toolResult || {};
        rec.rtype = event === 'postToolUseFailure' ? 'failure' : clip(result.resultType, 30);
        const failed = rec.rtype && !/^success$/i.test(rec.rtype);
        if (rec.kind === 'task' || rec.kind === 'collect') {
          const text = result.textResultForLlm;
          if (typeof text === 'string' && !failed) rec.reportBytes = Buffer.byteLength(text);
          if (!failed && /^Output too large to read at once\b/.test(text)) rec.preview = true;
          else rec.rep = parseReport(text, failed);
          if (rec.kind === 'collect' && !rec.rep?.v) {
            if (!failed && ['cancelled', 'failed', 'completed'].includes(rec.rep?.status)) rec.workerStatus = rec.rep.status;
            rec.rep = null;
          }
          if (rec.kind === 'task' && !failed && typeof text === 'string' && !rec.rep?.v) {
            const launch = tryJson(text);
            const handle = launch?.agent_id || launch?.agentId || /^Agent ID:\s*([\w.-]+)/im.exec(text)?.[1];
            if (handle) rec.handle = detailText(handle, 100);
          }
        }
        if (failed) {
          const error = p.error || result.error;
          rec.err = clip(typeof error === 'string' ? error : error?.message || error?.reason, MAX_SCAN);
        }
      }
      return rec;
    }
    case 'subagentStart':
      return { ...base, name: clip(p.agentName, 60), tcid: p.toolCallId || p.parentToolCallId || null };
    case 'subagentStop':
      return { ...base, name: clip(p.agentName, 60), stop: clip(p.stopReason, 40), rep: parseReport(p.response, false, final),
        reportBytes: typeof p.response === 'string' ? Buffer.byteLength(p.response) : undefined };
    case 'agentStop':
      return { ...base, stop: clip(p.stopReason, 40) };
    case 'sessionEnd':
      return { ...base, reason: clip(p.reason, 40) };
    case 'errorOccurred':
      return { ...base, err: clip(p.error && p.error.message ? p.error.message : p.error, 200) };
    default:
      return null;
  }
}

function findJsonObjects(text) {
  const out = [];
  const fence = /```(?:json)?\s*\n([\s\S]*?)```/g;
  let m;
  while ((m = fence.exec(text)) !== null) {
    const value = tryJson(m[1]);
    if (value) out.push(value);
  }
  if (out.length) return out;
  const whole = tryJson(text);
  if (whole) return [whole];
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const value = tryJson(text.slice(start, end + 1));
    if (value) out.push(value);
  }
  return out;
}

function tryJson(text, onSyntaxError) {
  try {
    const value = JSON.parse(String(text).trim());
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err;
    // A parser error can contain excerpts of the assignment. Keep only the offset.
    onSyntaxError?.(/\bposition \d+\b/.exec(err.message)?.[0]);
    return null;
  }
}

function assignmentError(payload, roster, aliases, config) {
  const args = payload.toolArgs;
  if (!TASK_TOOL.test(payload.toolName) || typeof args?.prompt !== 'string') return null;
  const agent = resolveAgent(args.agent_type || args.agentName, roster, aliases);
  if (!agent) return null;
  // preToolUse sees the caller's prompt before subagentStart adds the contract.
  if (/^\s*(?:<current_datetime>[^<]*<\/current_datetime>\s*)?<agentsteam-contract(?=[\s>])/.test(args.prompt)) {
    return 'Send only the assignment. The plugin supplies the startup contract separately.';
  }
  if (config?.experimentalModes && (args.model || args.reasoning_effort || args.context_tier)) {
    return 'Experimental calls must not override the model, reasoning effort or context tier. Use the client and profile defaults.';
  }
  // Consultations and Clara's prose assignments are not JSON envelopes.
  if (agent === 'clara') return null;
  const prefix = /^(?:Helena handoff to Rafael: approved briefing\.|Rafael work order to ([a-z-]+)\.|(Bruno|Marina|Victor|Sofia) task to ([a-z-]+)\.)\s*/.exec(args.prompt);
  if (!prefix) return null;
  const target = prefix[1] || prefix[3] || COORDINATOR;
  if (target !== agent) return 'Assignment recipient does not match the selected agent.';
  const payloadText = args.prompt.slice(prefix[0].length).trim();
  const body = prefix[1] ? payloadText.replace(/^WO recovery\.\s*/, '') : payloadText;
  const fenced = /^```(?:json)?[ \t]*\r?\n([\s\S]*)\r?\n```$/.exec(body);
  let location;
  const obj = tryJson(fenced ? fenced[1] : body, offset => { location = offset; });
  const version = prefix[1] ? COORDINATOR_REPORT : prefix[2] ? `${prefix[2].toLowerCase()}.task.v1` : 'helena.briefing.v1';
  if (!obj || (obj.version !== version && !(agent === 'isabela' && obj.version === 'sofia.evaluation-assignment.v1'))) {
    return `Incomplete or invalid assignment JSON${location ? ` at ${location}` : ''}. Supply only one complete envelope after the prefix or recovery marker; check quotes, arrays and version.`;
  }
  if (prefix[1]) {
    const streams = Array.isArray(obj.workstreams) ? obj.workstreams : [];
    const numbered = obj.wo_id != null || streams.some(w => w?.wo_id);
    if (!streams.some(w => w?.contact === agent && (!numbered || w.wo_id === obj.wo_id)) ||
        (numbered && (!WO_ID.test(obj.wo_id) || !ACTIVITY_ID.test(obj.activity_id)))) {
      return 'Missing or invalid workstream selection for this contact and activity.';
    }
    if (numbered && (args.prompt.length > MAX_SCAN || streams.length > MAX_PLAN_TASKS)) {
      return 'Numbered assignment exceeds the plan limits. Send a smaller complete plan slice with the selected WO.';
    }
    if (agent === 'tomas' && streams.some(w => w?.assignment === 'promote') &&
        (numbered || !require('./lessons.cjs').validPromotion(obj, roster))) {
      return 'Incomplete lesson approval: supply the configured memory home, proposal ID and exact approved lesson or revocation line with a valid destination.';
    }
    if (numbered && config?.experimentalModes) return routingError(obj, config);
  }
  if (prefix[2] && config?.experimentalModes && WO_ID.test(obj.task_id)) {
    const item = Array.isArray(obj.task_plan) && obj.task_plan.find(t => t?.task_id === obj.task_id);
    const id = value => displayName(value, aliases)?.toLowerCase?.();
    const checks = Array.isArray(item?.checks) ? item.checks.map(id) : [];
    const edit = prefix[2] === 'Bruno' && ['implement', 'fix'].includes(obj.operation);
    if (checks.includes(id(item?.owner)) || (edit && (!checks.includes('pedro') || checks.includes(agent)))) {
      return 'Keep independent checks distinct from the author and include Pedro on development changes.';
    }
  }
  if (prefix[1] && agent === 'tomas' && obj.workstreams.some(w => w?.assignment === 'record')) {
    const activity = obj.activity_id;
    const { checkpoint_id: checkpoint, decision_ids: decisions } = obj.memory || {};
    const numbered = (id, base) => typeof id === 'string' && id.startsWith(base) && /^[1-9]\d*$/.test(id.slice(base.length));
    const stream = obj.workstreams[0];
    if (!ACTIVITY_ID.test(activity) || !numbered(checkpoint, `${activity}.`) ||
        !Array.isArray(decisions) || !decisions.every(id => numbered(id, `DEC-${activity}-`)) || new Set(decisions).size !== decisions.length ||
        obj.workstreams.length !== 1 || stream.contact !== 'tomas' || !Array.isArray(stream.inputs) || !stream.inputs.length) {
      return 'Incomplete closing record: check the activity, checkpoint, decision IDs and record inputs.';
    }
  }
  return null;
}

function detailText(value, max = MAX_DETAIL_TEXT) {
  return typeof value === 'string' ? clip(value, max) || null : null;
}

function orderList(...lists) {
  const items = [...new Set(lists.flat().map(value => detailText(value)).filter(Boolean))];
  if (items.length <= MAX_DETAIL_ITEMS) return items;
  return [...items.slice(0, MAX_DETAIL_ITEMS), `… ${items.length - MAX_DETAIL_ITEMS} more not recorded`];
}

// Keep board-safe fields only. Criteria and completion evidence are positional:
// dropping a blank or deduplicating a list would change what a pass refers to.
function publicOrder(item, index) {
  const issues = [];
  const id = detailText(item?.wo_id, MAX_TASK_ID);
  const contact = detailText(item?.contact, 60);
  const title = detailText(item?.assignment);
  if (!WO_ID.test(id)) issues.push('Missing or invalid WO ID.');
  if (!CONTACTS.has(contact)) issues.push('Missing or invalid responsible contact.');
  if (!title || item.assignment.length > MAX_DETAIL_TEXT) issues.push('Missing or oversized assignment.');
  const list = (field, required = true) => {
    const raw = item?.[field];
    const limit = field === 'depends_on' ? MAX_PLAN_TASKS : MAX_DETAIL_ITEMS;
    if (!Array.isArray(raw) || (required && !raw.length) || raw.length > limit ||
        raw.some(s => typeof s !== 'string' || !s.trim() || s.length > MAX_DETAIL_TEXT)) {
      issues.push(`Missing, invalid or oversized ${field} list.`);
    }
    return Array.isArray(raw) ? raw.slice(0, limit).map(s => detailText(s) || '') : [];
  };
  return {
    id: id || `Invalid WO ${index + 1}`, contact: contact || 'unassigned', title,
    deliverables: list('deliverables'), criteria: list('acceptance_criteria'),
    done: list('definition_of_done'), verification: list('verification'),
    reads: item?.reads === undefined ? [] : list('reads', false),
    writes: list('writes', false), deps: list('depends_on', false), issues,
  };
}

function parseWorkOrder(prompt, callee, config) {
  if (typeof prompt !== 'string' || !prompt) return null;
  const text = prompt.length > MAX_SCAN ? prompt.slice(0, MAX_SCAN) : prompt;
  if (callee === COORDINATOR && text.startsWith('Helena consultation to Rafael: no work is authorized.')) return { consultation: true };
  const obj = findJsonObjects(text)[0] || {};
  const numbered = obj.version === COORDINATOR_REPORT && (obj.wo_id != null ||
    (Array.isArray(obj.workstreams) && obj.workstreams.some(item => item?.wo_id)));
  const stream = callee && Array.isArray(obj.workstreams)
    ? obj.workstreams.find(item => item?.contact === callee && (!numbered || item.wo_id === obj.wo_id)) : null;
  const roundText = Array.isArray(obj.workstreams) ? JSON.stringify(stream?.inputs || []) : text;
  const roundMatch = /round["']?\s*[:=]\s*["']?([1-9])/i.exec(roundText);
  const wo = {
    v: detailText(obj.version, 60),
    op: detailText(obj.operation || obj.mode || obj.type, 40),
    obj: detailText(obj.objective || obj.goal || obj.title),
    round: Number.isInteger(obj.round) ? obj.round : roundMatch ? Number(roundMatch[1]) : null,
    assignment: detailText(stream?.assignment || obj.assignment),
    deliverables: orderList(stream?.deliverables, obj.deliverables),
    criteria: numbered ? orderList(stream?.acceptance_criteria) : orderList(stream?.acceptance_criteria, obj.acceptance_criteria, obj.criteria),
    verification: orderList(stream?.verification, obj.verification, obj.expected_evidence),
    task: detailText(obj.task_id, MAX_TASK_ID),
    plan: taskPlan(obj.task_plan),
  };
  if (obj.version === 'helena.briefing.v1' && Array.isArray(obj.constraints) && obj.constraints.includes('critique: required')) {
    wo.requiredCritique = true;
  }
  if (numbered) {
    wo.id = detailText(obj.wo_id, MAX_TASK_ID);
    wo.activity = detailText(obj.activity_id, 100);
    wo.note = detailText(obj.dispatch_note);
    const mode = observeMode(wo.note, config, obj.constraints);
    if (mode) wo.mode = mode;
    const streams = Array.isArray(obj.workstreams) ? obj.workstreams : [];
    wo.integrity = obj.integrity === 'v2' || streams.some(s => s?.contact === 'bruno' &&
      s.definition_of_done?.some?.(d => /^DOD-/.test(d))) ? 'v2' : undefined;
    wo.orders = streams.slice(0, MAX_PLAN_TASKS).map(publicOrder);
    if (streams.length > MAX_PLAN_TASKS) wo.orderTotal = streams.length;
    if (callee === 'bruno' && Array.isArray(stream?.inputs)) {
      const charges = [];
      for (const input of stream.inputs) {
        const m = typeof input === 'string' && /^bruno: prepaid (D[1-9]\d*) ([1-3])\/3 ([1-9]|[12]\d|30)\/30( probe)?$/.exec(input);
        if (m) charges.push({ id: m[1], rounds: Number(m[2]), used: Number(m[3]), probe: Boolean(m[4]) });
      }
      if (charges.length) wo.charges = charges;
    }
    if (!stream || !WO_ID.test(wo.id) || !ACTIVITY_ID.test(wo.activity) || obj.user_approval !== 'approved') {
      wo.issue = 'Missing or invalid WO selection, contact, activity or approval.';
    }
  }
  const files = obj.version === 'sofia.evaluation-assignment.v1' ? obj.evidence_files : obj.target_files;
  if (callee === 'pedro' && obj.version === 'bruno.task.v1' && obj.operation === 'verify' && obj.user_approval === 'approved') {
    wo.qa = true;
    if (typeof obj.correction === 'string' && obj.correction.trim()) wo.correction = true;
  }
  const refs = referenceIds(numbered ? stream?.inputs : files, wo.id || wo.task);
  if (refs.length) wo.refs = refs;
  const reports = referenceIds(files, 'report');
  if (reports.length) wo.reports = reports;
  if (callee === 'tomas' && wo.assignment === 'record' && (obj.activity_id || obj.memory?.checkpoint_id)) {
    const ids = obj.memory?.decision_ids;
    wo.record = {
      activity: detailText(obj.activity_id, 100),
      checkpoint: detailText(obj.memory?.checkpoint_id, 120),
      decisions: Array.isArray(ids) && ids.every(id => typeof id === 'string' && /^DEC-[\w-]+-\d+$/.test(id)) ? ids : null,
    };
    if (wo.v === COORDINATOR_REPORT && obj.user_approval === 'approved' && wo.record.decisions && Array.isArray(stream?.inputs)) {
      for (const input of stream.inputs) {
        const tag = typeof input === 'string' && /^human decision: (DEC-[\w-]+-[1-9]\d*) \| (.{1,120})$/.exec(input);
        if (tag && tag[1].startsWith(`DEC-${wo.record.activity}-`) && ids.includes(tag[1]) && tag[2].trim()) {
          (wo.humanDecisions ??= []).push({ id: tag[1], choice: clip(tag[2], 120) });
        }
      }
    }
  }
  if (wo.plan.length === MAX_PLAN_TASKS && obj.task_plan.length > MAX_PLAN_TASKS) wo.planTotal = obj.task_plan.length;
  if (wo.v === 'rafael.work-order.v1' && text.trimStart().replaceAll('\r\n', '\n')
    .startsWith(`Rafael work order to ${callee}.\nWO recovery.\n`)) wo.recovery = true;
  // Helena's briefing says whether the user opted out of memory (memory.cjs reads it).
  const mem = detailText(obj.memory, 40);
  if (mem) wo.mem = mem;
  return Object.values(wo).some(value => Array.isArray(value) ? value.length : value) ? wo : null;
}

// Keep only the fields the Tasks view needs from the lead's plan (contract section 4).
function taskPlan(items) {
  if (!Array.isArray(items)) return [];
  // A dropped check or dependency could make a task look accepted, so record why.
  const ids = (list, max, field, issues) => {
    if (list === undefined || list === null) return [];
    if (!Array.isArray(list)) {
      issues.push(`The plan gives this task a ${field} value that is not a list of IDs.`);
      return [];
    }
    const values = list.map(value => detailText(value, 60));
    if (values.some(value => !value)) issues.push(`The plan gives this task a ${field} entry that is not an ID.`);
    const unique = [...new Set(values.filter(Boolean))];
    if (unique.length > max) issues.push(`The plan lists ${unique.length} ${field} IDs for this task; the board keeps ${max}.`);
    return unique.slice(0, max);
  };
  const plan = new Map();
  for (const item of items) {
    const id = detailText(item?.task_id, MAX_TASK_ID);
    if (!id || plan.has(id)) continue;
    const issues = [];
    if (WO_ID.test(id) && (!item.title || !item.owner || !Array.isArray(item.checks) || !Array.isArray(item.depends_on))) {
      issues.push('The specialist plan is incomplete.');
    }
    plan.set(id, {
      id,
      title: detailText(item.title, 200),
      owner: detailText(item.owner, 60),
      checks: ids(item.checks, 8, 'checks', issues),
      deps: ids(item.depends_on, 12, 'depends_on', issues),
      issues,
    });
    if (plan.size === MAX_PLAN_TASKS) break;
  }
  return [...plan.values()];
}

function critiqueItems(items, fields) {
  if (!Array.isArray(items)) return [];
  const selected = [];
  for (const item of items) {
    const id = detailText(item?.id, 40);
    if (!id) continue;
    const entry = { id };
    for (const key of fields) {
      const text = detailText(item[key], key === 'severity' || key === 'status' ? 40 : MAX_DETAIL_TEXT);
      if (text) entry[key] = text;
    }
    selected.push(entry);
    if (selected.length === MAX_DETAIL_ITEMS) break;
  }
  return selected;
}

function reportReasons(obj, scan, questions, failed) {
  const reasons = new Set();
  const add = value => {
    if (typeof value === 'string' && value.trim()) reasons.add(clip(value, MAX_SCAN));
  };
  for (const q of questions) add(q.question);
  add(obj.blocked_reason);
  add(obj.rejection_reason);
  if (!failed && !questions.length && !reasons.size) return [];
  add(obj.reason);
  add(obj.error?.message || obj.error);
  add(/^Blocker:[ \t]*(.+)$/im.exec(scan)?.[1]);
  if (reasons.size) return [...reasons];

  // Older reports may explain a refusal only in a failed handoff or finding.
  add(obj.message);
  add(obj.summary);
  for (const key of ['assignments', 'verification', 'lead_responses']) {
    if (!Array.isArray(obj[key])) continue;
    for (const item of obj[key]) {
      if (item?.delivery === 'failed' || item?.verdict === 'fail' || BLOCKED_STATUS.test(item?.status)) add(item?.summary);
    }
  }
  if (reasons.size) return [...reasons];
  for (const key of ['findings', 'not_verified', 'limitations']) {
    if (!Array.isArray(obj[key])) continue;
    for (const item of obj[key]) add(item?.claim || item);
  }
  return [...reasons];
}

// An example inside a proposal is not a terminal report for the file hook.
function finalReport(text) {
  if (typeof text !== 'string') return null;
  const end = text.trim();
  if (!end.endsWith('```')) return end.startsWith('{') ? tryJson(end) : null;
  const start = end.lastIndexOf('\n```json') + 1;
  if (!end.startsWith('```json', start)) return null;
  return tryJson(end.slice(start + 7, -3));
}

function parseReport(text, toolFailed = false, final = null) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const scan = text.length > MAX_SCAN ? text.slice(-MAX_SCAN) : text;
  const obj = final || finalReport(text) || findJsonObjects(scan).at(-1);
  if (obj?.version === 'agentsteam.report-ref.v1') return { note: 'Full report in the session attachment.' };
  if (!obj) {
    if (toolFailed) return { reasons: [clip(text, MAX_SCAN)] };
    if (text.startsWith('AgentsTeam attachment:')) return { note: 'Full report in the attachment.' };
    return { note: clip(text, 160) };
  }
  const status = clip(obj.status || obj.state || obj.outcome, 60);
  const verdict = clip(obj.verdict || obj.overall_verdict, 40);
  const findings = Array.isArray(obj.findings) ? obj.findings.length : null;
  const questions = Array.isArray(obj.open_questions) ? obj.open_questions.filter(q => q?.blocking === true) : [];
  const failed = toolFailed || BLOCKED_STATUS.test(status) || /^fail$/i.test(verdict);
  const report = {
    v: clip(obj.version, 60),
    status,
    verdict,
    assessment: clip(obj.assessment, 40),
    round: Number.isInteger(obj.round) ? obj.round : null,
    findings,
    blocking: questions.length,
    reasons: reportReasons(obj, scan, questions, failed),
  };
  if (obj.version === 'bruno.report.v1' && Array.isArray(obj.evidence)) {
    const totals = obj.evidence.filter(s => typeof s === 'string' && /^bruno: corrections (\d|[12]\d|30)\/30$/.test(s));
    if (totals.length === 1) {
      const defects = [];
      for (const item of obj.evidence) {
        const match = typeof item === 'string' && /^bruno: (D[1-9]\d*) \| (WO-[1-9]\d*) \| [^|]* \| ([0-3])\/3 \|/.exec(item);
        if (match) defects.push({ id: match[1], wo: match[2], rounds: Number(match[3]) });
      }
      report.ledger = { used: Number(totals[0].split(' ')[2].split('/')[0]), defects };
    }
  }
  if (obj.wo_result && typeof obj.wo_result === 'object') {
    const result = obj.wo_result;
    const evidence = list => Array.isArray(list) && list.length <= MAX_DETAIL_ITEMS
      ? list.map(item => ({ ...(typeof item?.id === 'string' ? { id: detailText(item.id, 50), kind: detailText(item.kind, 20) } : {}),
        status: detailText(item?.status, 40), evidence: detailText(item?.evidence) })) : [];
    report.result = {
      id: detailText(result.wo_id, MAX_TASK_ID),
      plan: Array.isArray(result.task_plan) && (result.task_plan.length === 0 ||
        (result.task_plan.length === 1 && result.task_plan[0]?.task_id === result.wo_id)) ? taskPlan(result.task_plan) : null,
      acceptance: evidence(result.acceptance), done: evidence(result.done),
    };
  }
  if (obj.version === CRITIQUE_REPORT) {
    report.findingDetails = critiqueItems(obj.findings, ['severity', 'location', 'claim', 'evidence', 'suggested_change']);
    report.priorFindings = critiqueItems(obj.prior_findings, ['status', 'evidence']);
    report.priorCount = Array.isArray(obj.prior_findings) ? obj.prior_findings.length : 0;
  }
  if (obj.version === COORDINATOR_REPORT && Array.isArray(obj.lead_responses)) {
    report.responses = obj.lead_responses.slice(0, MAX_PLAN_TASKS).map(item => {
      const contact = detailText(item?.contact, 60)?.toLowerCase() || null;
      return {
        id: detailText(item?.wo_id, MAX_TASK_ID),
        contact: contact?.startsWith(PREFIX) ? contact.slice(PREFIX.length) : contact,
        delivery: detailText(item?.delivery, 40),
        summary: detailText(item?.summary),
      };
    }).filter(item => item.contact);
  }
  return report;
}

function mergeFindings(previous = [], next = []) {
  const byId = new Map();
  for (const item of [...previous, ...next]) byId.set(item.id, { ...byId.get(item.id), ...item });
  return [...byId.values()].slice(0, MAX_DETAIL_ITEMS);
}

// A tool result can repeat just the status or part of the subagent's report.
function mergeReport(previous, next) {
  if (!previous || !next) return next || previous;
  if (previous.v === 'agentsteam.handoff.v1' && previous.status === 'blocked') return previous;
  const report = {
    ...(next.status || next.verdict ? next : previous),
    v: next.v || previous.v,
    status: BLOCKED_STATUS.test(previous.status) ? previous.status : next.status || previous.status,
    verdict: previous.verdict && previous.verdict !== 'pass' ? previous.verdict : next.verdict || previous.verdict,
    blocking: Math.max(previous.blocking || 0, next.blocking || 0),
    reasons: [...new Set([...(previous.reasons || []), ...(next.reasons || [])])],
  };
  if (previous.v === CRITIQUE_REPORT || next.v === CRITIQUE_REPORT) {
    report.v = CRITIQUE_REPORT;
    report.round = next.round ?? previous.round;
    report.assessment = next.assessment || previous.assessment;
    report.findingDetails = mergeFindings(previous.findingDetails, next.findingDetails);
    report.priorFindings = mergeFindings(previous.priorFindings, next.priorFindings);
    if (previous.findings != null || next.findings != null) {
      report.findings = Math.max(previous.findings || 0, next.findings || 0, report.findingDetails.length);
    }
    report.priorCount = Math.max(previous.priorCount || 0, next.priorCount || 0, report.priorFindings.length);
  }
  const responses = next.responses?.length ? next.responses : previous.responses;
  if (responses) report.responses = responses;
  if (previous.ledger || next.ledger) report.ledger = next.ledger || previous.ledger;
  if (previous.result || next.result) report.result = next.result || previous.result;
  return report;
}

module.exports = { childAssignment,
  COORDINATOR, LEADS, WO_ID, ACTIVITY_ID, BLOCKED_STATUS, DELIVERED, primaryResponse, verificationRun,
  extract, parseReport, publicOrder, mergeReport, orderList, clip, displayName,
};
