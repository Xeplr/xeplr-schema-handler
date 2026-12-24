// Templating: text for sentences, typed values for steps, and dates written
// the way a person writes them.
var test = require('node:test');
var assert = require('node:assert');
var t = require('../index');

var ctx = {
  steps: { fetch: { output: { rows: [{ id: 1 }, { id: 2 }], count: 2, ok: true, empty: '' } } },
  params: { month: '2026-09-01', name: 'Acme' },
  trigger: { window: { from: '2026-08-31T18:30:00.000Z', to: '2026-09-30T18:30:00.000Z' } }
};

test('interpolate is text: a list becomes JSON, a missing path nothing', function() {
  assert.equal(t.interpolate('{steps.fetch.output.rows}', ctx), '[{"id":1},{"id":2}]');
  assert.equal(t.interpolate('n={steps.fetch.output.count}, x={nope.here}', ctx), 'n=2, x=');
  assert.equal(t.interpolate('{{literal}}', ctx), '{literal}');
});

test('resolve keeps a single binding\'s type', function() {
  assert.deepEqual(t.resolve('{steps.fetch.output.rows}', ctx), [{ id: 1 }, { id: 2 }]);
  assert.strictEqual(t.resolve('{steps.fetch.output.count}', ctx), 2);
  assert.strictEqual(t.resolve('{steps.fetch.output.ok}', ctx), true);
  assert.strictEqual(t.resolve(' {steps.fetch.output.count} ', ctx), 2);
  assert.strictEqual(t.resolve('{nope}', ctx), null);
});

test('...and anything with text around a binding is text', function() {
  assert.strictEqual(t.resolve('{steps.fetch.output.count} rows', ctx), '2 rows');
  assert.strictEqual(t.resolve('{params.name}-{params.month}', ctx), 'Acme-2026-09-01');
  assert.strictEqual(t.resolve(7, ctx), 7);
});

test('resolveAll walks objects and arrays', function() {
  var out = t.resolveAll({ from: '{steps.fetch.output.rows}', title: 'For {params.name}', list: ['{steps.fetch.output.count}'] }, ctx);
  assert.deepEqual(out, { from: [{ id: 1 }, { id: 2 }], title: 'For Acme', list: [2] });
});

test('date: a date-only value is that calendar day, in any format', function() {
  assert.equal(t.interpolate('{params.month|date:YYYY-MM}', ctx), '2026-09');
  assert.equal(t.interpolate('{params.month|date:MMM YYYY}', ctx), 'Sep 2026');
  assert.equal(t.interpolate('{params.month|date:MMMM}', ctx), 'September');
  assert.equal(t.interpolate('{params.month|date:DD/MM/YY}', ctx), '01/09/26');
  assert.equal(t.interpolate('{params.month|date}', ctx), '2026-09-01');
  assert.equal(t.interpolate('{params.month|date:[Q]M}', ctx), 'Q9');
});

test('date: an instant is written in the zone asked for', function() {
  // September in India begins at 18:30 UTC on 31 August.
  assert.equal(t.interpolate('{trigger.window.from|date:YYYY-MM:Asia/Kolkata}', ctx), '2026-09');
  assert.equal(t.interpolate('{trigger.window.from|date:YYYY-MM:UTC}', ctx), '2026-08');
  assert.equal(t.interpolate('{trigger.window.from|date:DD MMM HH:mm:Asia/Kolkata}', ctx), '01 Sep 00:00');
  assert.equal(t.interpolate('{trigger.window.from|date:HH:mm:UTC}', ctx), '18:30');
});

test('date: without a zone, the server\'s own', function() {
  var d = new Date('2026-08-31T18:30:00.000Z');
  var expected = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  assert.equal(t.interpolate('{trigger.window.from|date:YYYY-MM}', ctx), expected);
});

test('a single binding with a pipe resolves to the formatted text', function() {
  assert.strictEqual(t.resolve('{params.month|date:YYYY-MM}', ctx), '2026-09');
});

test('nothing to format is nothing, not an error', function() {
  assert.equal(t.interpolate('Recon-{nope|date:YYYY-MM}.xlsx', ctx), 'Recon-.xlsx');
  assert.strictEqual(t.resolve('{steps.fetch.output.empty|date}', ctx), '');
});

test('refused, naming the problem: not a date, a bad zone, a format that does not exist', function() {
  assert.throws(function() { t.interpolate('{params.name|date:YYYY}', ctx); }, /\{params\.name\|date\} needs a date, and it is "Acme"/);
  assert.throws(function() { t.interpolate('{params.month|date:YYYY:Mars/Olympus}', ctx); }, /time zone "Mars\/Olympus"/);
  assert.throws(function() { t.interpolate('{params.month|dat:YYYY}', ctx); }, function(e) { return /there is no "dat"/.test(e.message) && e.code === 'TEMPLATE_INVALID'; });
});

test('braces that are not a binding behave as before', function() {
  assert.equal(t.interpolate('{"a": 1 | 2}', ctx), '');
  assert.equal(t.interpolate('a | b', ctx), 'a | b');
});

test('a list item is .0 or [0] — the second as conditions write it', function() {
  assert.equal(t.resolve('{steps.fetch.output.rows.1.id}', ctx), 2);
  assert.equal(t.resolve('{steps.fetch.output.rows[1].id}', ctx), 2);
  assert.deepEqual(t.resolve('{steps.fetch.output.rows[0]}', ctx), { id: 1 });
  assert.equal(t.interpolate('id {steps.fetch.output.rows[0].id}!', ctx), 'id 1!');
  assert.equal(t.resolve('{steps.fetch.output.rows[5].id}', ctx), null, 'an item that is not there is nothing');
  assert.deepEqual(t.resolveMapping({ first: 'steps.fetch.output.rows[0].id' }, ctx), { first: 1 });
  assert.equal(t.resolve('{d.list[0]|date:MMM YYYY}', { d: { list: ['2026-03-05'] } }), 'Mar 2026', 'pipes work after [0]');
});
