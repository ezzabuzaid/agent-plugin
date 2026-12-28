// Publish a message to every other BroadcastChannel of the same name in the
// process (main thread and workers). Native channels do not reach other
// processes or browser tabs; the package's file-based "node" method does.
import { deserialize } from 'node:v8';
import { esm, output } from './support/child.mjs';
import { inScratch } from './support/scratch.mjs';

// What a second channel of one name receives from the first.
const delivered = async (make, data = { n: 1, list: ['a'] }) => {
  const sender = make('node-native-probe');
  const receiver = make('node-native-probe');
  const received = new Promise((resolve) => {
    receiver.onmessage = (message) => resolve(message?.data ?? message);
  });
  await sender.postMessage(data);
  const timeout = new Promise((resolve) => setTimeout(() => resolve('nothing'), 2000).unref());
  const value = await Promise.race([received, timeout]);
  await sender.close();
  await receiver.close();
  return value;
};
const own = async (make) => {
  const channel = make('node-native-probe-self');
  let heard = 'nothing';
  channel.onmessage = () => {
    heard = 'own message';
  };
  await channel.postMessage('x');
  await new Promise((resolve) => setTimeout(resolve, 200));
  await channel.close();
  return heard;
};

// The value of `call`, source that uses `delivered`, `own` and `make` with the
// package's channels. Its "node" method keeps a Unix socket per channel in
// os.tmpdir(), read once as the package loads, and the system refuses a socket
// path of more than about 100 bytes. So the package runs in a child whose temp
// folder is its own working directory, by a relative path.
const packaged = (url, call) =>
  inScratch({}, async (cwd) => {
    const source = `
      import { serialize } from 'node:v8';
      import { BroadcastChannel as Channel } from ${JSON.stringify(url)};
      const make = (name, options) => new Channel(name, options);
      const delivered = ${delivered};
      const own = ${own};
      process.stdout.write(serialize(await ${call}).toString('base64'));`;
    return deserialize(Buffer.from(await output(esm(source), { cwd, env: { TMPDIR: '.' } }), 'base64'));
  });

export default {
  apis: ['globals:BroadcastChannel', 'js:BroadcastChannel'],
  reviewedAt: 'v26.13.1',
  replaces: {
    'broadcast-channel@7.4.0': {
      BroadcastChannel: {
        native: () => delivered((name) => new BroadcastChannel(name)),
        package: (module, { url }) => packaged(url, 'delivered(make)'),
      },
      'BroadcastChannel: Date in a message': {
        improves:
          'BroadcastChannel structured-clones a message, so a Date arrives as a Date; the package sends JSON through its files, so another process receives a string',
        native: () => delivered((name) => new BroadcastChannel(name), { at: new Date(0) }),
        // The file path is what another process receives. In one process the
        // package's fast path (on by default) races it and may hand over the
        // original object first, so the row turns the fast path off.
        package: (module, { url }) =>
          packaged(url, 'delivered((name) => make(name, { node: { useFastPath: false } }), { at: new Date(0) })'),
      },
      'BroadcastChannel: own messages': {
        native: () => own((name) => new BroadcastChannel(name)),
        package: (module, { url }) => packaged(url, 'own(make)'),
      },
    },
  },
};
