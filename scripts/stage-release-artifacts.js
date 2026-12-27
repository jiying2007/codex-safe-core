'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');

const products = new Map([
  ['@jiying2007/codex-safe-core', { kind: 'core' }],
  ['codex-commit-safe', { kind: 'vsix', schema: true, verifyLock: true }],
  ['codex-review-safe', { kind: 'vsix', schema: true, verifyLock: true, review: true }],
  ['codex-change-safe', { kind: 'vsix', npx: true }],
  ['codex-review-service', { kind: 'service' }],
]);

function run(cwd, command, args) {
  const result = spawnSync(command, args, { cwd, stdio: ['ignore', 2, 2] });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed (${result.status ?? result.signal})`);
}

function capture(cwd, command, args) {
  return execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 2] }).trim();
}

function checkCheckout(repo, product) {
  const git = (...args) => capture(repo, 'git', args);
  if (fs.realpathSync(git('rev-parse', '--show-toplevel')) !== repo) throw new Error('Use the product Git root');
  if (git('status', '--porcelain', '--untracked-files=normal', '--ignore-submodules=none')) {
    throw new Error('Use a clean product checkout');
  }
  const sha = git('rev-parse', 'HEAD');
  if (product.kind === 'core') return { sha, coreSha: sha };

  const corePath = path.join(repo, 'src', 'codex-safe-core');
  const coreSha = git('rev-parse', 'HEAD:src/codex-safe-core');
  if (capture(corePath, 'git', ['rev-parse', 'HEAD']) !== coreSha) {
    throw new Error('Check out src/codex-safe-core at the recorded gitlink');
  }
  return { sha, coreSha };
}

function stageVsix(repo, output, product, name, version) {
  const vsix = `${name}-${version}.vsix`;
  const dest = path.join(output, vsix);
  run(repo, 'npm', ['run', 'build']);
  if (product.npx) {
    run(repo, 'npx', ['--yes', '@vscode/vsce@3.9.2', 'package', '--no-dependencies', '--out', dest]);
  } else {
    run(repo, process.execPath, ['node_modules/@vscode/vsce/vsce', 'package', '--no-dependencies', '--out', dest]);
  }

  const entries = capture(repo, 'unzip', ['-Z1', dest]).split('\n');
  const required = ['extension/dist/extension.js'];
  if (product.schema) required.push('extension/dist/codex-safe.schema.json');
  if (product.review) required.push('extension/dist/src/codex.js', 'extension/dist/src/codex-safe-core/context-builder.js');
  for (const entry of required) {
    if (!entries.includes(entry)) throw new Error(`Missing packaged file: ${entry}`);
  }
  const excluded = product.npx
    ? /^extension\/(?:extension\.js$|(?:src|test|scripts)\/|package-lock\.json$)/
    : /^extension\/(?:extension\.js$|(?:src|test|scripts)(?:\/|$)|package-lock\.json$|tsconfig[^/]*\.json$|\.gitmodules$|\.gitignore$|\.gitattributes$|PUBLISHING\.md$)/;
  const leaked = entries.find(entry => excluded.test(entry) || (product.review && entry === 'extension/CONTRIBUTING.md'));
  if (leaked) throw new Error(`Development file in VSIX: ${leaked}`);
  return vsix;
}

function stagePackage(repo, output, product) {
  const [pack] = JSON.parse(capture(repo, 'npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', output]));
  if (!pack?.filename || path.basename(pack.filename) !== pack.filename) throw new Error('Missing npm package filename');
  if (product.kind === 'core') {
    run(repo, process.execPath, ['scripts/core-digests.js', '.', '--output', path.join(output, 'CORE_DIGESTS.json')]);
  }
  return pack.filename;
}

function main(args) {
  const usage = 'Usage: node stage-release-artifacts.js PRODUCT_GIT_ROOT EXISTING_OUTPUT_PARENT';
  if (args.length === 1 && args[0] === '--help') return console.log(usage);
  if (args.length !== 2 || process.platform !== 'linux') throw new Error(`${usage}\nRequires a Linux build runner.`);

  const repo = fs.realpathSync(args[0]);
  const outputParent = fs.realpathSync(args[1]);
  if (outputParent === repo || outputParent.startsWith(`${repo}${path.sep}`)) {
    throw new Error('Output directory must be outside the product checkout');
  }

  const { name, version } = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
  const product = products.get(name);
  if (!product || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) throw new Error('Unknown product or invalid version');
  const { sha, coreSha } = checkCheckout(repo, product);
  if (product.verifyLock) run(repo, 'npm', ['run', 'verify:lock']);
  if (product.kind !== 'core') run(repo, 'npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund']);

  const output = fs.mkdtempSync(path.join(outputParent, `${name.split('/').at(-1)}-`));
  console.error(`Staging directory: ${output}`);
  const artifact = product.kind === 'vsix' ? stageVsix(repo, output, product, name, version) : stagePackage(repo, output, product);
  const sbom = path.join(output, 'SBOM.spdx.json');
  if (product.kind === 'core') {
    run(repo, process.execPath, ['scripts/generate-sbom.js', sbom]);
  } else {
    const report = capture(repo, 'npm', ['sbom', '--sbom-format', 'spdx']);
    JSON.parse(report);
    fs.writeFileSync(sbom, `${report}\n`);
  }
  const files = [artifact, 'SBOM.spdx.json'];
  if (product.kind === 'core') files.push('CORE_DIGESTS.json');
  const artifacts = Object.fromEntries(files.map(file => [file, createHash('sha256')
    .update(fs.readFileSync(path.join(output, file))).digest('hex')]));
  fs.writeFileSync(path.join(output, 'SHA256SUMS'), files.map(file => `${artifacts[file]}  ${file}\n`).join(''));
  console.log(JSON.stringify({ stage: 'candidate', directory: output, product: name, version, sha, coreSha, artifacts }));
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
