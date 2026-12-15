// Release tags as `changeset publish` writes them: `<package name>@<version>`, where the name may be
// scoped (`@editora/core@1.5.3`) or not (`create-editora@0.1.0`).

const VERSION = /^\d+\.\d+\.\d+(?:-[\w.]+)?$/;

/**
 * Reads a tag against the workspace package names (a Set, or a Map keyed by name). Returns `{ name, version }` for a release tag of a
 * workspace package, or `{ reason }` saying why the tag is not one.
 */
export function parseReleaseTag(tag, packageNames) {
  const at = tag.lastIndexOf('@');
  if (at <= 0) return { reason: 'not a <package>@<version> tag' };
  const name = tag.slice(0, at);
  const version = tag.slice(at + 1);
  if (!VERSION.test(version)) return { reason: `"${version}" is not a version` };
  if (!packageNames.has(name)) return { reason: `no workspace package named ${name}` };
  return { name, version };
}
