import test from 'node:test';
import assert from 'node:assert/strict';
import { getErrorMessage } from '../src/utils/getErrorMessage.js';

test('getErrorMessage distinguishes network failures, timeouts, 401, 429, and 5xx responses', () => {
  const networkMsg = getErrorMessage({ isAxiosError: true, message: 'Network Error' });
  assert.match(networkMsg, /Unable to reach the server/i);

  const timeoutMsg = getErrorMessage({ isAxiosError: true, code: 'ECONNABORTED', message: 'timeout of 20000ms exceeded' });
  assert.match(timeoutMsg, /took too long/i);

  const err401 = getErrorMessage({
    isAxiosError: true,
    response: { status: 401, data: { error: 'Invalid email or password' } },
  });
  assert.equal(err401, 'Invalid email or password');

  const default401 = getErrorMessage({
    isAxiosError: true,
    response: { status: 401, data: {} },
  });
  assert.match(default401, /401|Authentication failed/i);

  const err429Generic = getErrorMessage({
    isAxiosError: true,
    response: { status: 429, data: 'Too Many Requests' },
  });
  assert.match(err429Generic, /429|Too many requests/i);

  const err429Custom = getErrorMessage({
    isAxiosError: true,
    response: { status: 429, data: { error: 'Too many login attempts from this IP, please try again after 15 minutes' } },
  });
  assert.match(err429Custom, /15 minutes/i);

  const err500 = getErrorMessage({
    isAxiosError: true,
    response: { status: 500, data: { error: 'Something went wrong' } },
  });
  assert.match(err500, /Server error \(500\)/i);

  const err502Html = getErrorMessage({
    isAxiosError: true,
    response: { status: 502, data: '<!DOCTYPE html><html><body>Bad Gateway</body></html>' },
  });
  assert.match(err502Html, /Server unavailable \(502\)/i);
  assert.doesNotMatch(err502Html, /DOCTYPE|html/i);
  assert.doesNotMatch(err502Html, /Unable to reach the server/i);
});
