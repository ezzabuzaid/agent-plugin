// The configs a lint row's `on` can name: the package a user installs for each,
// the export that is its plugin when that is not the default one, and the peers
// the user installs with it. probe.mjs checks each lint row against them.
const ZUKHRUF_ESLINT = '@zukhruf/eslint@0.8.858';
// The host installs these; the plugins and parsers are dependencies of the package.
const PEERS = ['typescript-eslint@8.74.0', 'typescript@6.0.2'];

export default {
  'modern-node/recommended': {
    from: `${ZUKHRUF_ESLINT}/modern-node`,
    config: 'recommended',
    peers: PEERS,
  },
  'zukhruf/base': {
    from: ZUKHRUF_ESLINT,
    config: 'base',
    peers: PEERS,
  },
  'manifest/recommended': {
    from: `${ZUKHRUF_ESLINT}/nx`,
    export: 'manifest',
    config: 'recommended',
    peers: [...PEERS, '@nx/devkit@24.1.1', '@nx/eslint-plugin@24.1.1'],
  },
};
