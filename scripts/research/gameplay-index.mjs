// Regenerate review indexes under artifacts, leaving the published snapshot untouched.
// Run the port census in the same output directory first. See docs/research/gameplay-audit.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { parseSync } from 'rolldown/utils';
import { withSources } from '../port/ts.mjs';

const output = process.argv[2] ?? 'artifacts/gameplay-audit';
mkdirSync(output, { recursive: true });
const census = JSON.parse(readFileSync(output + '/census.json', 'utf8'));
const status = new Map(census.queue.map((q) => [q.name, q.status]));
const review = readFileSync('docs/research/gameplay-audit/commands.md', 'utf8');
const commands = new Map();
const expected = new Map();
for (const line of review.split('\n')) {
  const row = line.match(/^\| (\w+) \| \[`([A-Z0-9_]+)`\]/);
  if (!row) continue;
  const [, verdict, name] = row;
  if (commands.has(name)) throw Error('Duplicate command row for ' + name);
  const columns = line.split('|').map((value) => value.trim());
  commands.set(name, verdict);
  expected.set(name, { count: Number(columns[3].replaceAll(',', '')), first: columns[4].replaceAll('`', '') });
}
if (!commands.size) throw Error('Could not read the command table');
function write(name, rows) {
  writeFileSync(output + '/' + name + '.tsv', rows.map((row) => row.join('\t')).join('\n') + '\n');
}

// Parse the entire tree. The comment column is a search aid, not a defect count.
const inventory = [
  ['file', 'lines', 'review_method', 'functions_including_callbacks', 'comment_matches', 'comment_line_ranges'],
];
const sourcePaths = execFileSync('git', ['ls-files', '-z', 'src'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
const flags =
  /\b(?:unimplemented|stand-in|not (?:yet )?(?:ported|simulated|supported|modelled|implemented)|authored|unsupported|approximation|placeholder|does nothing|not drawn|stubbed|todo|fixme)\b/i;
for (const path of sourcePaths) {
  const text = readFileSync(path, 'utf8');
  const lines = text.split('\n').length - Number(text.endsWith('\n'));
  if (!path.endsWith('.ts')) {
    inventory.push([path, lines, 'inventory', '', '', '']);
    continue;
  }
  const parsed = parseSync(path, text);
  if (parsed.errors.length) throw Error('Parse errors in ' + path);
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  function at(pos) {
    let l = 0,
      r = starts.length;
    while (l + 1 < r) {
      const m = (l + r) >> 1;
      if (pos < starts[m]) r = m;
      else l = m;
    }
    return l + 1;
  }
  const comments = parsed.comments
    .filter((c) => flags.test(c.value))
    .map((c) => {
      const l = at(c.start),
        r = at(c.end);
      return l === r ? String(l) : l + '-' + r;
    });
  let count = 0;
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (['FunctionExpression', 'ArrowFunctionExpression', 'FunctionDeclaration'].includes(node.type)) count++;
    for (const child of Object.values(node)) if (child && typeof child === 'object') visit(child);
  }
  visit(parsed.program);
  inventory.push([path, lines, 'AST', count, comments.length, comments.join(',')]);
}
write('source', inventory);

await withSources(async (load) => {
  const { readScmHeader, decodeScmInstructions } = await load('/src/assets/scm.ts');
  const { readImgIndex, readImgEntry } = await load('/src/assets/img.ts');
  const dir = 'public/play/world/files/scripts/';
  const bytes = new Uint8Array(readFileSync(dir + 'main.scm')),
    header = readScmHeader(bytes);
  const img = new Blob([readFileSync(dir + 'script.img')]),
    idx = await readImgIndex(img);
  const index = [['script', 'command', 'review', 'census', 'sites', 'decimal_byte_offsets']];
  const requests = [['script', 'offset', 'kind', 'operand']];
  let decoded = 0,
    reviewed = 0;
  function block(name, instructions) {
    decoded += instructions.length;
    const ops = new Map();
    for (const { name: op, offset, parameters } of instructions) {
      if (op === 'REQUEST_ANIMATION' || op === 'LOAD_SPECIAL_CHARACTER') {
        const value = parameters[op === 'REQUEST_ANIMATION' ? 0 : 1].value;
        const kind = op === 'REQUEST_ANIMATION' ? 'animation' : 'actor';
        requests.push([name, offset, kind, typeof value === 'string' ? value.toLowerCase() : '']);
      } else if (op === 'REQUEST_MODEL') {
        const { type, value } = parameters[0];
        // Variable operands are storage offsets, never literal model IDs.
        const id = [1, 4, 5].includes(type) ? value : undefined;
        if (id < 0) {
          const nameRef = header.objectNames[-id];
          if (!nameRef) throw Error('Missing used-object entry ' + id);
          requests.push([name, offset, 'object', nameRef.toLowerCase()]);
        } else {
          const kind = id > 0 && id < 290 ? 'pedestrian' : id >= 400 && id <= 611 ? 'vehicle' : 'other';
          requests.push([name, offset, kind, id ?? '']);
        }
      }
      if (!commands.has(op)) continue;
      if (!ops.has(op)) ops.set(op, []);
      ops.get(op).push(offset);
      reviewed++;
    }
    for (const op of [...ops.keys()].sort()) {
      const v = ops.get(op);
      index.push([name, op, commands.get(op), status.get(op) ?? 'unflagged', v.length, v.join(',')]);
    }
  }
  block('MAIN', decodeScmInstructions(bytes, header.entry, header.mainSize));
  for (const m of header.missions) {
    const instructions = decodeScmInstructions(bytes, m.start, m.end);
    block(
      m.index + '-' + (instructions.find((t) => t.name === 'SCRIPT_NAME')?.parameters[0].value ?? ''),
      instructions,
    );
  }
  const streamed = header.streamed.map((s) => [s.name.toLowerCase() + '.scm', s.size]);
  for (const [name, size] of streamed.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const entry = idx.find((e) => e.name.toLowerCase() === name);
    if (!entry) throw Error('Missing ' + name);
    const buffer = await readImgEntry(img, entry);
    try {
      block(name, decodeScmInstructions(buffer, 0, size));
    } catch (error) {
      if (name !== 'aaa.scm' || size !== 8) throw error;
      console.warn('Excluded', name, size, error.message);
    }
  }
  if (decoded !== census.totals.instructions) throw Error('Instruction total differs from the supplied census');
  // Validate the prose table against the same traversal order as the published script index.
  const totals = new Map();
  for (const [blockName, op, , , count, offsets] of index.slice(1)) {
    if (!totals.has(op)) totals.set(op, { count: 0, first: blockName + '@' + offsets.split(',')[0] });
    totals.get(op).count += count;
  }
  for (const [op, row] of expected) {
    const actual = totals.get(op);
    if (!actual || row.count !== actual.count || row.first !== actual.first) {
      throw Error('Check commands.md for ' + op + ', decoded ' + JSON.stringify(actual));
    }
  }
  write('sites', index);
  write('request-sites', requests);
  console.log({ files: sourcePaths.length, commands: commands.size, decoded, reviewed });
});
