// Bundles src/ and the few third-party modules it actually uses into one file,
// so the published package has zero runtime dependencies: `npx devland-mcp`
// downloads exactly the code that was built and tested here, and no install-time
// version resolution (or install script) of transitive packages ever happens.
//
// Also writes, next to the bundle:
//   THIRD_PARTY_LICENSES.md  license texts of every bundled package (required by their licenses)
//   sbom.cdx.json            CycloneDX SBOM of the bundled packages, for scanners
import { build } from "esbuild";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const root = join(dirname(new URL(import.meta.url).pathname), "..");
const out = join(root, "dist");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

rmSync(out, { recursive: true, force: true });

const result = await build({
  entryPoints: [join(root, "src/index.ts")],
  outfile: join(out, "index.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  // Readable output on purpose: anyone can audit what they run.
  minify: false,
  legalComments: "none", // full license texts go to THIRD_PARTY_LICENSES.md instead
  metafile: true,
  logLevel: "warning",
  // Some bundled CommonJS code calls require(); give ESM output a real one.
  banner: { js: 'import { createRequire as __devlandCreateRequire } from "node:module";\nconst require = __devlandCreateRequire(import.meta.url);' },
});

// Which packages ended up in the bundle?
const pkgDirs = new Set();
for (const input of Object.keys(result.metafile.inputs)) {
  const m = input.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
  if (m) pkgDirs.add(m[1]);
}

const components = [...pkgDirs]
  .map((dir) => {
    const p = JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8"));
    const licenseFile = readdirSync(join(root, dir)).find((f) => /^(license|licence|copying)(\.|$)/i.test(f));
    return {
      name: p.name,
      version: p.version,
      license: typeof p.license === "string" ? p.license : "SEE LICENSE TEXT",
      text: licenseFile ? readFileSync(join(root, dir, licenseFile), "utf8").trim() : null,
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

const missing = components.filter((c) => !c.text).map((c) => c.name);
if (missing.length) throw new Error(`No license file found for bundled package(s): ${missing.join(", ")}`);

writeFileSync(
  join(out, "THIRD_PARTY_LICENSES.md"),
  `# Third-party software in ${pkg.name} ${pkg.version}\n\n` +
    `dist/index.js bundles the following packages:\n\n` +
    components.map((c) => `- ${c.name}@${c.version} (${c.license})`).join("\n") +
    "\n\n" +
    components.map((c) => `## ${c.name}@${c.version}\n\n\`\`\`\n${c.text}\n\`\`\``).join("\n\n") +
    "\n",
);

const purl = (name, version) => `pkg:npm/${name.replace("@", "%40")}@${version}`;
writeFileSync(
  join(out, "sbom.cdx.json"),
  JSON.stringify(
    {
      bomFormat: "CycloneDX",
      specVersion: "1.5",
      version: 1,
      metadata: {
        component: { type: "application", name: pkg.name, version: pkg.version, purl: purl(pkg.name, pkg.version), "bom-ref": purl(pkg.name, pkg.version) },
      },
      components: components.map((c) => ({
        type: "library",
        name: c.name,
        version: c.version,
        purl: purl(c.name, c.version),
        "bom-ref": purl(c.name, c.version),
        licenses: [{ expression: c.license }],
      })),
      dependencies: [{ ref: purl(pkg.name, pkg.version), dependsOn: components.map((c) => purl(c.name, c.version)) }],
    },
    null,
    2,
  ) + "\n",
);

if (!existsSync(join(out, "index.js"))) throw new Error("bundle missing");
console.error(`bundled ${components.length} packages into dist/index.js: ${components.map((c) => `${c.name}@${c.version}`).join(", ")}`);
