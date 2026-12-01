'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const contract=require('../core-contract.json');
const registry=require('../family-registry.json');
const {CONSUMERS}=require('./family-release-state');
const {readSnapshot}=require('./checkout-family-snapshot');

const repoRoot=path.resolve(__dirname,'..');
const fixture=JSON.parse(fs.readFileSync(path.join(repoRoot,'test','fixtures','family-golden.json'),'utf8'));

function evaluate(coreRoot){
  const context=require(path.resolve(coreRoot,'context-builder.js'));
  const rules=require(path.resolve(coreRoot,'review-rules.js'));
  const result={reviewRules:[],evidence:[]};
  for(const item of fixture.reviewRules){
    const out=rules.evaluateReviewRules(item.changedPaths,item.rules);
    const actualRules=out.violations.map(value=>value.rule);
    assert.deepEqual(actualRules,item.expectedRules,`${item.name}: rule output drift`);
    if(item.expectedChangedPaths)assert.deepEqual([...out.changedPaths],item.expectedChangedPaths,`${item.name}: path normalization drift`);
    result.reviewRules.push({name:item.name,rules:actualRules,changedPaths:[...out.changedPaths]});
  }
  for(const item of fixture.evidence){
    const out=context.buildReviewEvidenceChunks({diff:item.diff,maxBytes:item.maxBytes,maxChunks:item.maxChunks});
    const chunkPaths=[...new Set(out.chunks.flatMap(chunk=>chunk.paths))];
    assert.deepEqual(chunkPaths,item.expectedChunkPaths,`${item.name}: chunk paths drift`);
    assert.deepEqual(out.excluded.map(value=>({path:value.path,kind:value.kind})),item.expectedExcluded,`${item.name}: exclusions drift`);
    assert.equal(out.complete,item.expectedComplete,`${item.name}: completeness drift`);
    result.evidence.push({name:item.name,chunkPaths,excluded:out.excluded.map(value=>({path:value.path,kind:value.kind})),complete:out.complete,coverageGaps:[...out.coverageGaps]});
  }
  return result;
}

function rootsFromSnapshot(file,familyDir){
  const snapshot=readSnapshot(file);
  const digest=crypto.createHash('sha256').update(JSON.stringify(registry)).digest('hex');
  if(snapshot.schemaVersion!==contract.familySnapshotVersion||snapshot.registry?.schemaVersion!==registry.schemaVersion||snapshot.registry?.digest!==digest)throw new Error('Family golden snapshot registry/version drift.');
  if(typeof snapshot.consumers!=='object'||Array.isArray(snapshot.consumers)||Object.keys(snapshot.consumers).length!==CONSUMERS.length||!CONSUMERS.every(name=>Object.hasOwn(snapshot.consumers,name)))throw new Error('Family golden snapshot consumer set drift.');
  return [repoRoot,...CONSUMERS.map(name=>path.resolve(familyDir,name,'src','codex-safe-core'))];
}
function main(args=process.argv.slice(2)){
  let roots=args.length?args:[repoRoot];
  if(args[0]==='--snapshot'){
    if(args.length!==3)throw new Error('Usage: family-golden.js --snapshot SNAPSHOT FAMILY_DIR');
    roots=rootsFromSnapshot(args[1],args[2]);
  }
  const baseline=evaluate(roots[0]);
  for(const root of roots.slice(1))assert.deepEqual(evaluate(root),baseline,`Family golden behavior drift: ${root}`);
  process.stdout.write(`${JSON.stringify(baseline)}\n`);
}
if(require.main===module)main();
module.exports={evaluate,rootsFromSnapshot,main};
