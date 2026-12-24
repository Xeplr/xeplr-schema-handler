// Simple placeholder interpolation. `{name}` and `{a.b.c}` are resolved
// against `context` via dotted paths. Unknown paths render as empty string.
// Use `{{` and `}}` for literal braces.
//
// A PIPE formats the value: `{trigger.window.from|date:YYYY-MM}`. Today there
// is one, `date` (see formatDate). A file named after the period it holds,
// an email subject saying which month — both need the date written the way a
// person writes it, not as 2026-09-01T00:00:00.000Z.
//
// TWO WAYS TO RESOLVE:
//   interpolate / interpolateAll   always text: what goes into a sentence
//   resolve / resolveAll           a value that is ONE binding keeps its type
//                                  ("{steps.fetch.output.rows}" stays a list,
//                                  "{params.count}" a number); anything with
//                                  text around it is text, as interpolate
//                                  makes it. What a step hands to the next.

var { getPath } = require('./mapping');

var OPEN_SENTINEL = '\u0001';
var CLOSE_SENTINEL = '\u0002';

// A list item is .0 or [0] — the second as conditions (the formula language) write it.
var PATH = /^[A-Za-z_$][A-Za-z0-9_$-]*(\.[A-Za-z0-9_$-]+|\[\d+\])*$/;
var PIPE = /^([a-z]+)(?::(.*))?$/;

var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

// Longest first, so MMMM is not read as MM twice.
var TOKENS = /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|HH|mm|ss/g;

/** A date-only string is that calendar day, wherever the server is. */
var DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function templateError(message) {
  var err = new Error(message);
  err.code = 'TEMPLATE_INVALID';
  err.status = 400;
  return err;
}

/**
 * The calendar parts of a value, in `zone` (an IANA name such as
 * Asia/Kolkata) or, without one, the server's own time zone.
 *
 * Why a zone at all: a job's period is two instants, stored in UTC. September
 * in India begins at 2026-08-31T18:30Z, which written in UTC is August.
 */
function partsOf(value, zone, path) {
  var fmt = zone ? zoneFormat(zone, path) : null;
  if (typeof value === 'string') {
    var only = DATE_ONLY.exec(value.trim());
    if (only) return { Y: +only[1], M: +only[2], D: +only[3], h: 0, m: 0, s: 0 };
  }
  var d = value instanceof Date ? value : new Date(typeof value === 'number' ? value : String(value));
  if (isNaN(d.getTime())) {
    throw templateError('{' + path + '|date} needs a date, and it is ' + JSON.stringify(value) + '.');
  }
  if (!zone) {
    return { Y: d.getFullYear(), M: d.getMonth() + 1, D: d.getDate(), h: d.getHours(), m: d.getMinutes(), s: d.getSeconds() };
  }
  var p = {};
  fmt.formatToParts(d).forEach(function(part) { p[part.type] = part.value; });
  return { Y: +p.year, M: +p.month, D: +p.day, h: +p.hour, m: +p.minute, s: +p.second };
}

/** A formatter for `zone`; a name that is not a zone is refused even for a date-only value. */
function zoneFormat(zone, path) {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' });
  } catch (e) {
    throw templateError('{' + path + '|date} names the time zone "' + zone + '", which is not one. Use a name such as Asia/Kolkata or UTC.');
  }
}

function pad(n) { return n < 10 ? '0' + n : String(n); }

/**
 * `date:FORMAT` or `date:FORMAT:ZONE`. FORMAT tokens: YYYY YY MMMM MMM MM M
 * DD D HH mm ss; text in [brackets] is written as it is. No format is
 * YYYY-MM-DD. The zone is the last part only when it looks like one (has a
 * "/", or is UTC), so `date:HH:mm` is a time and not a zone called "mm".
 */
function formatDate(value, arg, path) {
  var format = arg || 'YYYY-MM-DD';
  var zone = null;
  var cut = format.lastIndexOf(':');
  if (cut > -1) {
    var tail = format.slice(cut + 1).trim();
    if (tail.indexOf('/') > -1 || tail === 'UTC') { zone = tail; format = format.slice(0, cut); }
  }
  var t = partsOf(value, zone, path);
  return format.replace(TOKENS, function(token, literal) {
    if (literal !== undefined) return literal;
    switch (token) {
      case 'YYYY': return String(t.Y);
      case 'YY': return String(t.Y).slice(-2);
      case 'MMMM': return MONTHS[t.M - 1];
      case 'MMM': return MONTHS[t.M - 1].slice(0, 3);
      case 'MM': return pad(t.M);
      case 'M': return String(t.M);
      case 'DD': return pad(t.D);
      case 'D': return String(t.D);
      case 'HH': return pad(t.h);
      case 'mm': return pad(t.m);
      case 'ss': return pad(t.s);
    }
    return token;
  });
}

var PIPES = {
  date: formatDate
};

/**
 * The value one `{…}` stands for: the path's value, through its pipes.
 * Returns undefined for a path that is not there.
 *
 * Text inside braces that is not a path followed by known-looking pipes (a
 * JSON fragment, prose) is looked up whole, as it always was. A path with a
 * pipe this does not have is refused, naming it — a typo in `|date` must not
 * quietly write an empty file name.
 */
function lookup(expr, context) {
  var parts = expr.split('|');
  var path = parts[0].trim();
  if (parts.length === 1 || !PATH.test(path)) return getPath(context, expr.trim());
  var pipes = parts.slice(1).map(function(p) { return PIPE.exec(p.trim()); });
  if (pipes.some(function(m) { return !m; })) return getPath(context, expr.trim());
  var value = getPath(context, path);
  if (value === undefined || value === null || value === '') return value;
  pipes.forEach(function(m) {
    var fn = PIPES[m[1]];
    if (!fn) throw templateError('{' + expr.trim() + '}: there is no "' + m[1] + '". Formats: ' + Object.keys(PIPES).join(', ') + ', e.g. {' + path + '|date:YYYY-MM}.');
    value = fn(value, m[2], path);
  });
  return value;
}

function interpolate(template, context) {
  if (template == null) return '';
  var str = String(template)
    .split('{{').join(OPEN_SENTINEL)
    .split('}}').join(CLOSE_SENTINEL);
  str = str.replace(/\{([^{}]+)\}/g, function(_, expr) {
    var v = lookup(expr, context);
    if (v === undefined || v === null) return '';
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
  });
  return str.split(OPEN_SENTINEL).join('{').split(CLOSE_SENTINEL).join('}');
}

// Recursively interpolate all string values in a structure. Objects and
// arrays are walked; primitives other than strings are returned as-is.
function interpolateAll(value, context) {
  if (value == null) return value;
  if (typeof value === 'string') return interpolate(value, context);
  if (Array.isArray(value)) return value.map(function(v) { return interpolateAll(v, context); });
  if (typeof value === 'object') {
    var out = {};
    var keys = Object.keys(value);
    for (var i = 0; i < keys.length; i++) out[keys[i]] = interpolateAll(value[keys[i]], context);
    return out;
  }
  return value;
}

/**
 * One value, keeping its type when it is exactly one binding: the bound value
 * as it is (null when the path is not there). Anything else is text.
 */
function resolve(template, context) {
  if (typeof template !== 'string') return template;
  var whole = /^\{([^{}]+)\}$/.exec(template.trim());
  if (whole && template.trim().indexOf('{{') !== 0) {
    var v = lookup(whole[1], context);
    return v === undefined ? null : v;
  }
  return interpolate(template, context);
}

/** resolve, through objects and arrays. */
function resolveAll(value, context) {
  if (value == null) return value;
  if (typeof value === 'string') return resolve(value, context);
  if (Array.isArray(value)) return value.map(function(v) { return resolveAll(v, context); });
  if (typeof value === 'object') {
    var out = {};
    var keys = Object.keys(value);
    for (var i = 0; i < keys.length; i++) out[keys[i]] = resolveAll(value[keys[i]], context);
    return out;
  }
  return value;
}

module.exports = {
  interpolate: interpolate,
  interpolateAll: interpolateAll,
  resolve: resolve,
  resolveAll: resolveAll,
  formatDate: formatDate,
  PIPES: Object.keys(PIPES)
};
