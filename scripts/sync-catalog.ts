/**
 * Moves dependency versions written in a workspace (for example by
 * `shadcn add`) to the root catalog, and leaves `catalog:` in their place.
 *
 * A version that is already in the catalog always wins.
 */
import { Glob } from "bun";

interface PackageJson {
  workspaces?: { packages: string[]; catalog: Record<string, string> };
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[\w.]+)?$/;

const root = `${import.meta.dir}/../`;
const rootPath = `${root}package.json`;
const rootPackage: PackageJson = await Bun.file(rootPath).json();

if (!rootPackage.workspaces)
  throw new Error("The root package.json has no workspaces");
const { catalog, packages } = rootPackage.workspaces;

const write = (path: string, content: PackageJson) =>
  Bun.write(path, `${JSON.stringify(content, null, 2)}\n`);

const moved: string[] = [];
const manifests = packages.flatMap((pattern) =>
  Array.from(new Glob(`${pattern}/package.json`).scanSync({ cwd: root })),
);

const updates = manifests.map(async (path) => {
  const manifest: PackageJson = await Bun.file(root + path).json();
  let changed = false;

  for (const dependencies of [
    manifest.dependencies,
    manifest.devDependencies,
  ]) {
    if (!dependencies) continue;
    for (const [name, version] of Object.entries(dependencies)) {
      if (version.startsWith("catalog:") || version.startsWith("workspace:"))
        continue;
      if (!catalog[name] && !EXACT_VERSION.test(version)) {
        throw new Error(
          `${path}: "${name}" needs an exact version, found "${version}"`,
        );
      }
      catalog[name] ??= version;
      dependencies[name] = "catalog:";
      changed = true;
      moved.push(`${name}@${catalog[name]}`);
    }
  }

  return { path, manifest, changed };
});

const changes = (await Promise.all(updates)).filter((update) => update.changed);

if (changes.length > 0) {
  rootPackage.workspaces.catalog = Object.fromEntries(
    Object.entries(catalog).toSorted(([a], [b]) => a.localeCompare(b)),
  );
  await write(rootPath, rootPackage);
  await Promise.all(
    changes.map(({ path, manifest }) => write(root + path, manifest)),
  );
  console.log(`Moved to the catalog: ${moved.join(", ")}`);
}
