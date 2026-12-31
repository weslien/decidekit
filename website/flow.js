export const DEFAULT_INTENT = 'Build and asynchronously materialize pending spend by stage. Allow compatible additive updates and keep 500 rows.';

export const EXAMPLE_INTENTS = {
  spend: {
    tag: '01 // SPEND', label: 'Pending spend', description: 'Metrics → stage totals → browser table',
    intent: DEFAULT_INTENT,
  },
  budget: {
    tag: '02 // BUDGET', label: 'Customer budget', description: 'All metrics → customer totals → preview',
    intent: 'Summarize budget by customer across all metric rows. Pin the reviewed version and preview at most 100 rows.',
  },
  status: {
    tag: '03 // STATUS', label: 'Approval counts', description: 'Onboarding rows → approval counts → preview',
    intent: 'Count onboarding rows by approval. Use the onboarding status datasource, pin version 1, and preview at most 100 rows.',
  },
  rows: {
    tag: '04 // ROWS', label: 'Raw telemetry', description: 'Telemetry events → projected rows → preview',
    intent: 'Extract raw customer onboarding telemetry events. Keep all rows, pin version 1, and preview at most 100 rows.',
  },
};

export const STEPS = [
  { id: 'goal', title: 'Define the outcome', kicker: '01 // GOAL', instruction: 'What decision should this pipeline support?', art: 'target' },
  { id: 'datasource', title: 'Choose the evidence', kicker: '02 // DATASOURCE', instruction: 'Which versioned rows can answer it?', art: 'database' },
  { id: 'filter', title: 'Bound the population', kicker: '03 // FILTER', instruction: 'Which rows belong in the analysis?', art: 'filter' },
  { id: 'shape', title: 'Choose the transformation', kicker: '04 // SHAPE', instruction: 'How should those rows become an answer?', art: 'aggregate' },
  { id: 'versioning', title: 'Set the version contract', kicker: '05 // VERSION', instruction: 'May compatible future versions advance this reference?', art: 'fork' },
  { id: 'limit', title: 'Cap the outcome', kicker: '06 // LIMIT', instruction: 'How many output rows should survive?', art: 'limit' },
  { id: 'execution', title: 'Choose the execution', kicker: '07 // EXECUTION', instruction: 'Preview the query or materialize an artifact?', art: 'rocket' },
  { id: 'review', title: 'Review and compute', kicker: '08 // REVIEW', instruction: 'Inspect the full dependency chain, then run it.', art: 'check' },
];

export const DATASOURCES = {
  metrics: {
    id: 'metrics', title: 'Onboarding metrics', version: 1, table: 'metrics', rowCount: 7, origin: 'embedded', originLabel: 'Built-in fictional CSV', description: 'Fictional customer budget, spend, stage, and approval rows.',
    schema: [
      ['customer', 'VARCHAR'], ['stage', 'VARCHAR'], ['owner', 'VARCHAR'], ['approval', 'VARCHAR'],
      ['budget', 'BIGINT'], ['spent', 'BIGINT'], ['remaining', 'BIGINT'], ['due', 'DATE'],
    ],
    csv: `customer,stage,owner,approval,budget,spent,remaining,due
Northwind,Discovery,Alex Morgan,Approved,50000,12000,38000,2026-12-30
Aster Health,Security review,Sam Lee,Pending,75000,21000,54000,2027-01-02
Example Labs,Portal setup,Priya Nair,Pending,40000,8000,32000,2027-01-05
Contoso,Validation,Maya Chen,Not started,60000,5000,55000,2027-01-09
Northstar Labs,Implementation,Alex Morgan,Pending,55000,18000,37000,2027-01-12
Bluebird Health,Security review,Sam Lee,Pending,65000,22000,43000,2027-01-15
Acme Corp,Validation,Maya Chen,Not started,45000,9000,36000,2027-01-18`,
  },
  onboarding: {
    id: 'onboarding', title: 'Onboarding status', version: 1, table: 'onboarding', rowCount: 4, origin: 'embedded', originLabel: 'Built-in fictional CSV', description: 'Fictional customer onboarding status rows.',
    schema: [['customer', 'VARCHAR'], ['stage', 'VARCHAR'], ['owner', 'VARCHAR'], ['approval', 'VARCHAR'], ['due', 'DATE']],
    csv: `customer,stage,owner,approval,due
Northwind,Discovery,Alex Morgan,Approved,2026-12-30
Aster Health,Security review,Sam Lee,Pending,2027-01-02
Example Labs,Portal setup,Priya Nair,Pending,2027-01-05
Contoso,Validation,Maya Chen,Not started,2027-01-09`,
  },
  plans: {
    id: 'plans', title: 'Subscription plans', version: 1, table: 'plans', rowCount: 4, origin: 'embedded', originLabel: 'Built-in fictional CSV', description: 'Fictional customer plan, region, seat, and approval rows.',
    schema: [['customer', 'VARCHAR'], ['plan', 'VARCHAR'], ['region', 'VARCHAR'], ['approval', 'VARCHAR'], ['seats', 'BIGINT'], ['monthly_cost', 'BIGINT']],
    csv: `customer,plan,region,approval,seats,monthly_cost
Northwind,Team,EU,Approved,12,240
Aster Health,Team,US,Pending,20,400
Example Labs,Solo,EU,Pending,1,20
Contoso,Enterprise,US,Not started,80,1600`,
  },
  expenses: {
    id: 'expenses', title: 'Alternate expenses', version: 1, table: 'expenses', rowCount: 4, origin: 'embedded', originLabel: 'Built-in fictional CSV', description: 'A second fictional spend dataset with different totals.',
    schema: [['customer', 'VARCHAR'], ['stage', 'VARCHAR'], ['approval', 'VARCHAR'], ['spent', 'BIGINT'], ['expense_date', 'DATE']],
    csv: `customer,stage,approval,spent,expense_date
Northwind,Discovery,Approved,7000,2026-12-29
Aster Health,Security review,Pending,11000,2027-01-03
Example Labs,Portal setup,Pending,6000,2027-01-06
Northstar Labs,Implementation,Pending,9000,2027-01-13`,
  },
  telemetry: {
    id: 'telemetry', title: 'Raw telemetry', version: 1, table: 'telemetry', rowCount: 2, origin: 'embedded', originLabel: 'Built-in fictional CSV', description: 'Fictional product event rows.',
    schema: [['project', 'VARCHAR'], ['example', 'BOOLEAN'], ['event_type', 'VARCHAR'], ['document_id', 'VARCHAR']],
    csv: `project,example,event_type,document_id
customer-onboarding,true,document.opened,brief
customer-onboarding,true,workflow.simulated,run-sim-004`,
  },
};

const example = (columns, rows) => ({ columns, rows });
const option = (id, label, description, prior, extra = {}) => ({ id, label, description, prior, ...extra });

export function sourceRowCount(source) {
  return source.rowCount ?? Math.max(0, source.csv.split('\n').length - 1);
}

export function sourceSample(source) {
  if (source.sample) return source.sample;
  const lines = source.csv.trim().split('\n');
  return { columns: source.schema.map(([name]) => name), rows: lines.slice(1, 4).map((line) => line.split(',')) };
}

export function sourceOrigin(source) {
  return source.origin === 'local-file' ? 'LOCAL FILE' : source.origin === 'cors-url' ? 'CORS URL' : 'EMBEDDED';
}

export function compatibleGoals(source) {
  const columns = Object.fromEntries(source.schema);
  const goals = [];
  if (['stage', 'approval', 'spent'].every((name) => columns[name]) && numericFor(source, 'spent')) goals.push('spend');
  if (['customer', 'approval', 'budget'].every((name) => columns[name]) && numericFor(source, 'budget')) goals.push('budget');
  if (columns.customer && columns.approval) goals.push('status');
  goals.push('rows');
  return goals;
}

export function createSession(intent = DEFAULT_INTENT) {
  return { intent, answers: {}, history: [], step_index: 0, status: 'active', result: null };
}

export function currentStep(session) {
  return STEPS[session.step_index] || STEPS[STEPS.length - 1];
}

export function getOptions(stepId, session) {
  const goal = session.answers.goal;
  const datasource = session.answers.datasource ? DATASOURCES[session.answers.datasource] : null;
  const names = datasource ? datasource.schema.map(([name]) => name) : [];
  if (stepId === 'goal') {
    const schemas = Object.values(DATASOURCES).flatMap((source) => source.schema);
    const options = [];
    if (schemas.some(([name]) => name === 'stage') && schemas.some(([name, type]) => name === 'spent' && type.match(/INT/i))) {
      options.push(option('spend', 'Spend analysis', 'SUM(spent) by a business dimension', 1.4, { example: example(['stage', 'total_spent'], [['Security review', 43000], ['Implementation', 18000], ['Portal setup', 8000]]) }));
    }
    if (schemas.some(([name]) => name === 'customer') && schemas.some(([name, type]) => name === 'budget' && type.match(/INT/i))) {
      options.push(option('budget', 'Budget analysis', 'SUM(budget) by customer or stage', 1.0, { example: example(['customer', 'total_budget'], [['Aster Health', 75000], ['Contoso', 60000], ['Acme Corp', 45000]]) }));
    }
    if (schemas.some(([name]) => name === 'approval')) {
      options.push(option('status', 'Status counts', 'COUNT(*) by approval, customer, or stage', 0.8, { example: example(['approval', 'row_count'], [['Pending', 4], ['Not started', 2], ['Approved', 1]]) }));
    }
    options.push(option('rows', 'Row-level extract', 'Return projected rows without aggregation', 0.2, { example: example(['customer', 'approval'], [['Northwind', 'Approved'], ['Aster Health', 'Pending'], ['Contoso', 'Not started']]) }));
    return options;
  }
  if (stepId === 'datasource') {
    return Object.values(DATASOURCES).filter((source) => compatibleGoals(source).includes(goal)).map((source) => {
      const sample = sourceSample(source);
      return option(source.id, source.title, `${sourceOrigin(source)} · ${sourceRowCount(source)} rows · ${source.schema.length} columns · schema v${source.version}`, source.id === 'metrics' ? 1.3 : source.id === 'onboarding' ? 0.8 : 0.4, {
        datasource: source,
        example: example(sample.columns.slice(0, 3), sample.rows.map((row) => row.slice(0, 3))),
        exampleKind: 'source',
      });
    });
  }
  if (stepId === 'filter') {
    if (!names.includes('approval')) return [option('all', 'All rows', 'No approval column exists', 0.5)];
    return [
      option('open', 'Open onboarding', 'approval != Approved', 1.0, { example: example(['customer', 'approval'], [['Aster Health', 'Pending'], ['Example Labs', 'Pending'], ['Contoso', 'Not started']]) }),
      option('pending', 'Pending only', 'approval = Pending', 1.5, { example: example(['customer', 'approval'], [['Aster Health', 'Pending'], ['Example Labs', 'Pending'], ['Northstar Labs', 'Pending']]) }),
      option('all', 'All rows', 'No row filter', 0.2),
    ];
  }
  if (stepId === 'shape') return shapeOptions(goal, datasource);
  if (stepId === 'versioning') return [
    option('auto', 'Advance on compatible versions', 'Auto-additive with the same output contract', 1.2),
    option('pinned', 'Pin the reviewed version', 'Hold this datasource version', 0.4),
  ];
  if (stepId === 'limit') return [
    option('100', '100 rows', 'Small review sample', 0.5),
    option('500', '500 rows', 'Default output cap', 1.4),
    option('1000', '1,000 rows', 'Larger output cap', 0.8),
  ];
  if (stepId === 'execution') return [
    option('async', 'Materialize browser table', 'CREATE TABLE AS in this tab; no upload or durable storage', 1.3),
    option('preview', 'Preview only', 'Run the query without materializing', 0.5),
  ];
  return [];
}

function shapeOptions(goal, source) {
  if (!source) return [];
  if (goal === 'rows' || !['spend', 'budget', 'status'].includes(goal)) return [option('rows', 'Projected rows', 'Use an explicit column projection', 0.5)];
  const names = source.schema.map(([name]) => name);
  const metric = goal === 'spend' ? 'spent' : goal === 'budget' ? 'budget' : '*';
  const alias = goal === 'spend' ? 'total_spent' : goal === 'budget' ? 'total_budget' : 'row_count';
  const definitions = {
    spend: [
      ['stage', 'Spend by stage', 'SUM(spent) grouped by stage', 1.4, example(['stage', 'total_spent'], [['Security review', 43000], ['Implementation', 18000], ['Validation', 14000]])],
      ['customer', 'Spend by customer', 'SUM(spent) grouped by customer', 0.9, example(['customer', 'total_spent'], [['Aster Health', 21000], ['Bluebird Health', 22000], ['Northstar Labs', 18000]])],
    ],
    budget: [
      ['customer', 'Budget by customer', 'SUM(budget) grouped by customer', 1.2, example(['customer', 'total_budget'], [['Aster Health', 75000], ['Contoso', 60000], ['Acme Corp', 45000]])],
      ['stage', 'Budget by stage', 'SUM(budget) grouped by stage', 0.9, example(['stage', 'total_budget'], [['Security review', 140000], ['Implementation', 55000]])],
    ],
    status: [
      ['approval', 'Count by approval', 'COUNT(*) grouped by approval', 1.1, example(['approval', 'row_count'], [['Pending', 4], ['Not started', 2], ['Approved', 1]])],
      ['stage', 'Count by stage', 'COUNT(*) grouped by stage', 0.9],
      ['customer', 'Count by customer', 'COUNT(*) grouped by customer', 0.8],
    ],
  }[goal];
  const fixed = new Set(definitions.map(([name]) => name));
  const options = definitions.filter(([name]) => names.includes(name)).map(([name, label, description, prior, sample]) => option(name, label, description, prior, {
    groupBy: name, metric, alias, example: source.custom ? undefined : sample,
  }));
  for (const [name] of source.schema) {
    if (fixed.has(name) || name === metric || name === 'rows') continue;
    const label = goal === 'spend' ? `Spend by ${name}` : goal === 'budget' ? `Budget by ${name}` : `Count by ${name}`;
    const aggregation = goal === 'status' ? 'COUNT(*)' : `SUM(${metric})`;
    options.push(option(`column:${name}`, label, `${aggregation} grouped by actual column ${name}`, 0.5, { groupBy: name, metric, alias }));
  }
  options.push(option('rows', 'Raw rows', 'No aggregation; project actual source columns', 0.2));
  return options;
}

function numericFor(source, name) {
  return source.schema.find(([column]) => column === name)?.[1].match(/INT|HUGEINT|DECIMAL|DOUBLE|FLOAT|REAL|NUMERIC/i);
}

export function buildNodes(session) {
  const goal = session.answers.goal;
  const shape = session.answers.shape;
  const groupBy = shape?.startsWith('column:') ? shape.slice(7) : shape;
  const source = DATASOURCES[session.answers.datasource];
  if (!source) return [];
  const names = source.schema.map(([name]) => name);
  const projection = [];
  const include = (name) => { if (name && names.includes(name) && !projection.includes(name)) projection.push(name); };
  if (session.answers.filter !== 'all') include('approval');
  if (shape === 'rows' || !shape) names.forEach(include);
  else {
    include(groupBy);
    if (goal === 'spend') include('spent');
    if (goal === 'budget') include('budget');
  }
  const nodes = [{ id: 'source', type: 'source', table: source.table, columns: projection, referencedVersion: source.version, origin: source.origin || 'embedded', inputRows: sourceRowCount(source), autoAdditive: session.answers.versioning !== 'pinned' }];
  if (session.answers.filter && session.answers.filter !== 'all') {
    nodes.push({ id: 'filter', type: 'filter', column: 'approval', operator: session.answers.filter === 'open' ? '!=' : '=', value: session.answers.filter === 'open' ? 'Approved' : 'Pending' });
  }
  if (shape && shape !== 'rows') {
    nodes.push({ id: 'aggregate', type: 'aggregate', groupBy, function: goal === 'status' ? 'COUNT' : 'SUM', metric: goal === 'status' ? '*' : goal === 'spend' ? 'spent' : 'budget', alias: goal === 'status' ? 'row_count' : goal === 'spend' ? 'total_spent' : 'total_budget', direction: 'DESC' });
  }
  if (session.answers.limit) nodes.push({ id: 'limit', type: 'limit', value: Number(session.answers.limit) });
  const outputShape = String(shape || 'output').replace(/^column:/, 'column_').replace(/[^A-Za-z0-9_]/g, '_');
  nodes.push({ id: 'output', type: 'output', table: `retro_${goal || 'rows'}_${outputShape}`.slice(0, 60) });
  return nodes;
}

export function buildContext(session, options) {
  const step = currentStep(session);
  const datasource = session.answers.datasource ? DATASOURCES[session.answers.datasource] : null;
  return {
    goal: session.intent,
    include_history: true,
    current_step: step.id,
    answers: { ...session.answers },
    history: session.history.map(({ step, option_id, label }) => ({ step, option_id, label })),
    datasource: datasource ? { id: datasource.id, table: datasource.table, version: datasource.version, rowCount: sourceRowCount(datasource), origin: datasource.origin || 'embedded', schema: datasource.schema } : null,
    pipeline: buildNodes(session),
    valid_options: options.map(({ id, label, description }) => ({ id, label, description })),
  };
}

export function answerSession(session, selected) {
  const step = currentStep(session);
  const next = { ...session, answers: { ...session.answers, [step.id]: selected.id }, history: [...session.history, { step: step.id, option_id: selected.id, label: selected.label }], step_index: session.step_index + 1 };
  next.status = next.step_index >= STEPS.length - 1 ? 'review' : 'active';
  return next;
}

export function backSession(session, targetIndex) {
  const steps = STEPS.slice(0, targetIndex).map((step) => step.id);
  const answers = Object.fromEntries(Object.entries(session.answers).filter(([id]) => steps.includes(id)));
  return { ...session, answers, history: session.history.slice(0, targetIndex), step_index: targetIndex, status: 'active', result: null };
}

const quote = (value) => `"${String(value).replaceAll('"', '""')}"`;
const literal = (value) => `'${String(value).replaceAll("'", "''")}'`;

export function compileSQL(session, materialize = false) {
  const nodes = buildNodes(session);
  const source = nodes[0];
  let sql = `SELECT ${source.columns.map(quote).join(', ')} FROM ${quote(source.table)}`;
  let step = 0;
  for (const node of nodes.slice(1)) {
    if (node.type === 'output') continue;
    step += 1;
    const alias = quote(`step_${step}`);
    if (node.type === 'filter') {
      sql = `SELECT * FROM (${sql}) AS ${alias} WHERE ${quote(node.column)} ${node.operator} ${literal(node.value)}`;
    } else if (node.type === 'aggregate') {
      const metric = node.metric === '*' ? '*' : quote(node.metric);
      sql = `SELECT ${quote(node.groupBy)}, ${node.function}(${metric}) AS ${quote(node.alias)} FROM (${sql}) AS ${alias} GROUP BY ${quote(node.groupBy)} ORDER BY ${quote(node.alias)} ${node.direction}`;
    } else if (node.type === 'limit') {
      sql = `SELECT * FROM (${sql}) AS ${alias} LIMIT ${Number(node.value)}`;
    }
  }
  const output = nodes[nodes.length - 1];
  return materialize ? `CREATE TABLE ${quote(output.table)} AS ${sql}` : sql;
}

export function nativeSteps() {
  return STEPS.slice(0, -1).map((step) => {
    let all;
    if (step.id === 'goal') {
      all = getOptions('goal', { answers: {} });
    } else if (step.id === 'datasource') {
      all = getOptions('datasource', { answers: { goal: 'rows' } });
    } else if (step.id === 'shape') {
      const seen = new Set();
      all = ['spend', 'budget', 'status', 'rows'].flatMap((goal) => Object.values(DATASOURCES).flatMap((source) => getOptions('shape', { answers: { goal, datasource: source.id } }))).filter((option) => {
        if (seen.has(option.id)) return false;
        seen.add(option.id);
        return true;
      });
    } else {
      all = getOptions(step.id, { answers: { goal: 'spend', datasource: 'metrics' } });
    }
    return {
      id: step.id,
      title: step.title,
      question: {
        type: step.id === 'versioning' ? 'noul' : step.id === 'limit' ? 'score' : 'choice',
        instructions: step.instruction,
        criteria: Object.fromEntries(all.map((option) => [option.id, option.description])),
        options: all.map((option) => option.id),
        true_id: 'auto', false_id: 'pinned',
      },
      options: all,
    };
  });
}
