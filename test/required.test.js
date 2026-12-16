// A REQUIRED field given as nothing is missing: empty text, only spaces, an
// empty list. Anything else is kept as given — 0, false, a non-empty string —
// and a field that is not required may be empty.
var test = require('node:test');
var assert = require('node:assert/strict');
var { applySchema } = require('../index.js');

var schema = [
  { name: 'address', type: 'string', required: true },
  { name: 'tags', type: 'array', required: true },
  { name: 'count', type: 'number', required: true },
  { name: 'ok', type: 'boolean', required: true },
  { name: 'note', type: 'string' }
];
var good = { address: '12 MG Road', tags: ['a'], count: 0, ok: false, note: '' };

function refused(values) {
  try { applySchema(schema, values, 'field'); return null; } catch (err) { return err; }
}

test('empty text, only spaces, an empty list: missing when required', function() {
  [['address', ''], ['address', '   '], ['tags', []]].forEach(function(c) {
    var err = refused(Object.assign({}, good, { [c[0]]: c[1] }));
    assert.ok(err, c[0] + ' = ' + JSON.stringify(c[1]) + ' should be refused');
    assert.match(err.message, new RegExp('Missing required field field: ' + c[0]));
  });
});

test('0, false and real text are given; a field that is not required may be empty', function() {
  var out = applySchema(schema, good, 'field');
  assert.deepEqual(out, good);
});

test('missing still missing; a default still fills a missing one', function() {
  assert.match(refused({ tags: ['a'], count: 1, ok: true }).message, /address/);
  var out = applySchema([{ name: 'kind', type: 'string', required: true, default: 'x' }], {}, 'field');
  assert.deepEqual(out, { kind: 'x' });
});
