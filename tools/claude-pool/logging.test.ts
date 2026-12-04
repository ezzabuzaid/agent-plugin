import assert from 'node:assert/strict';
import { test } from 'node:test';

import { messageOf } from './logging.ts';

/** A failed connect as Node's happy-eyeballs connect reports it: one inner error per address tried, the code of the last. */
function connectError(code: string, address: string, port: number) {
  return Object.assign(new Error(`connect ${code} ${address}:${port}`), {
    code,
    address,
    port,
  });
}

test('an AggregateError with no message is named by its code and the distinct codes and addresses of its inner errors', () => {
  const error = Object.assign(
    new AggregateError([
      connectError('ENETUNREACH', '2607:6bc0::10', 443),
      connectError('ETIMEDOUT', '160.79.104.10', 443),
      connectError('ETIMEDOUT', '160.79.104.10', 443),
    ]),
    { code: 'ETIMEDOUT' },
  );

  assert.equal(
    messageOf(error),
    'AggregateError ETIMEDOUT (ENETUNREACH [2607:6bc0::10]:443, ETIMEDOUT 160.79.104.10:443)',
  );
});

test('an error with a message is named by its message alone', () => {
  const error = connectError('ECONNREFUSED', '127.0.0.1', 443);

  assert.equal(messageOf(error), 'connect ECONNREFUSED 127.0.0.1:443');
});
