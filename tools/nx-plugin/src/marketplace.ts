/**
 * The `source` folders of the plugins that a marketplace.json text lists with
 * a path, as written; a plugin from git or npm has an object source and no
 * folder here.
 */
export function localPlugins(marketplaceJson: string): string[] {
  const manifest: unknown = JSON.parse(marketplaceJson);
  if (
    typeof manifest !== 'object' ||
    manifest === null ||
    !('plugins' in manifest) ||
    !Array.isArray(manifest.plugins)
  ) {
    return [];
  }
  const plugins: unknown[] = manifest.plugins;
  return plugins.flatMap((plugin) =>
    typeof plugin === 'object' &&
    plugin !== null &&
    'source' in plugin &&
    typeof plugin.source === 'string'
      ? [plugin.source]
      : [],
  );
}
