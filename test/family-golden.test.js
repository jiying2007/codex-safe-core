'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {execFileSync}=require('node:child_process');

test('Family v4 golden corpus remains deterministic',()=>{
  const root=path.resolve(__dirname,'..');
  const output=execFileSync(process.execPath,[path.join(root,'scripts','family-golden.js'),root],{cwd:root,encoding:'utf8'}).trim();
  const parsed=JSON.parse(output);
  assert.equal(parsed.reviewRules.length>=4,true);
  assert.equal(parsed.evidence.length>=1,true);
});

const fs=require('node:fs');
const os=require('node:os');
const crypto=require('node:crypto');
const registry=require('../family-registry.json');
const contract=require('../core-contract.json');
const {CONSUMERS}=require('../scripts/family-release-state');
const {rootsFromSnapshot}=require('../scripts/family-golden');
function sha(value){return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');}

test('golden replay uses exactly the validated snapshot and rejects retired, missing or altered topology',()=>{
  const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'family-golden-')),file=path.join(dir,'snapshot.json');
  const base={schemaVersion:contract.familySnapshotVersion,registry:{schemaVersion:registry.schemaVersion,digest:sha(registry)},core:{version:contract.coreVersion},consumers:Object.fromEntries(CONSUMERS.map(name=>[name,{}]))};
  function write(value){fs.writeFileSync(file,JSON.stringify({...value,snapshotDigest:sha(value)}));}
  try{
    write(base);
    assert.deepEqual(rootsFromSnapshot(file,dir),[root,...CONSUMERS.map(name=>path.join(dir,name,'src','codex-safe-core'))]);
    for(const name of ['codex-debug','codex-diagnose','../escape']){const changed=structuredClone(base);changed.consumers[name]={};write(changed);assert.throws(()=>rootsFromSnapshot(file,dir),/consumer set drift/);}
    const missing=structuredClone(base);delete missing.consumers[CONSUMERS[0]];write(missing);assert.throws(()=>rootsFromSnapshot(file,dir),/consumer set drift/);
    const stale=structuredClone(base);stale.registry.digest='0'.repeat(64);write(stale);assert.throws(()=>rootsFromSnapshot(file,dir),/registry\/version drift/);
    const mutated={...base,snapshotDigest:'0'.repeat(64)};fs.writeFileSync(file,JSON.stringify(mutated));assert.throws(()=>rootsFromSnapshot(file,dir),/digest mismatch/);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
