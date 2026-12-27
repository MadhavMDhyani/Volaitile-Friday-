import test from 'node:test';
import assert from 'node:assert/strict';
import {
  JAVA_LIVE_TEMPLATES,
  JS_LIVE_TEMPLATES,
  PYTHON_LIVE_TEMPLATES,
  isOffsetInStringOrComment,
} from '../src/utils/javaSnippets.js';

test('Java, JS/TS, and Python live templates include all required triggers and tab stops', () => {
  const javaTriggers = new Set(JAVA_LIVE_TEMPLATES.map((t) => t.trigger));
  for (const required of [
    'sout',
    'serr',
    'soutv',
    'psvm',
    'main',
    'fori',
    'iter',
    'ifn',
    'inn',
    'psf',
    'St',
  ]) {
    assert.equal(javaTriggers.has(required), true, `Missing Java template: ${required}`);
  }

  assert.equal(
    JS_LIVE_TEMPLATES.some((t) => t.trigger === 'clg' && t.insertText.includes('console.log')),
    true
  );

  const pyTriggers = new Set(PYTHON_LIVE_TEMPLATES.map((t) => t.trigger));
  assert.equal(pyTriggers.has('def'), true);
  assert.equal(pyTriggers.has('main'), true);
});

test('isOffsetInStringOrComment suppresses templates in strings and comments while allowing normal code', () => {
  // Java code vs strings & comments
  assert.equal(isOffsetInStringOrComment('public class Main {\n  sou', 'java'), false);
  assert.equal(isOffsetInStringOrComment('public class Main {\n  // sou', 'java'), true);
  assert.equal(isOffsetInStringOrComment('/* comment \n sou', 'java'), true);
  assert.equal(isOffsetInStringOrComment('String s = "hello sou', 'java'), true);
  assert.equal(isOffsetInStringOrComment('String s = "hello";\n  sou', 'java'), false);

  // JS/TS template literals vs ${expr}
  assert.equal(isOffsetInStringOrComment('const msg = `hello ${cl', 'javascript'), false);
  assert.equal(isOffsetInStringOrComment('const msg = `hello cl', 'javascript'), true);
  assert.equal(isOffsetInStringOrComment('// clg', 'typescript'), true);

  // Python # comments and triple quotes
  assert.equal(isOffsetInStringOrComment('# def', 'python'), true);
  assert.equal(isOffsetInStringOrComment('"""docstring\nmain', 'python'), true);
  assert.equal(isOffsetInStringOrComment('"""docstring"""\nmain', 'python'), false);
});
