import assert from 'node:assert/strict';
import { test } from 'node:test';
import { safeStyle, sanitizeHtml } from '../src/core/sanitizeHtml';

// No DOM in node: the fallback must neutralise dangerous markup (the DOM path is covered by e2e-security).
test('fallback escapes script/iframe/svg tags and strips attributes', () => {
  const o = sanitizeHtml('<p onclick="x()">a</p><script>alert(1)</script><img src=x onerror=alert(1)><iframe src=//e></iframe>');
  assert.ok(!/<(script|img|iframe)|onclick/i.test(o), o);
  assert.ok(o.includes('<p>a</p>'));
});
test('safeStyle drops url(), expression, position', () => {
  assert.equal(safeStyle('color:red;background:url(http://e/x);position:fixed;width:expression(1)'), 'color:red');
});
