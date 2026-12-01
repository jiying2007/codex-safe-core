#!/usr/bin/env node
'use strict';

const fs=require('node:fs');
const contract=require('../core-contract.json');
const registry=require('../family-registry.json');
const {CONSUMERS,CORE_REPO,OWNER,collectFamilyState,downloadJson,exactImmutableRelease,githubJson}=require('./family-release-state');

function isSha(value){return /^[0-9a-f]{40}$/.test(String(value||''));}
function isDigest(value){return /^[0-9a-f]{64}$/.test(String(value||''));}
function releaseIsExact(release,{tag,headSha,tagSha}){return exactImmutableRelease(release,{tag,sha:headSha,tagSha});}
function consumerHeadIsAligned(state,core){
  if(!state||!core||!isSha(state.sha)||!isSha(core.sha)||!state.version)return false;
  if(state.aligned!==true||state.runtimeAligned!==true||state.contractAligned!==true)return false;
  if(!isSha(state.corePin?.sha)||!isDigest(state.corePin?.runtimeDigest)||!isDigest(core.digests?.runtimeDigest))return false;
  return state.corePin.runtimeDigest===core.digests.runtimeDigest;
}
function distributionIdentity(value){return value?.receiptTag||value?.locator||value?.channel||null;}
function ciReceiptIdentity(value){return value?.receiptDigest||value?.receipt?.receiptDigest||value?.receipt?.digest||value?.runId||value?.receipt?.runId||null;}
function manifestMatches(manifest,{core,consumers}){
  if(!manifest||Number(manifest.schemaVersion)!==Number(contract.familyManifestVersion))return false;
  if(manifest.core?.version!==core.version||manifest.core?.sha!==core.sha||manifest.core?.release?.tagSha!==core.release?.tagSha)return false;
  if(manifest.core?.runtimeDigest!==core.digests?.runtimeDigest||manifest.core?.governanceDigest!==core.digests?.governanceDigest)return false;
  if(!manifest.consumers||typeof manifest.consumers!=='object'||Array.isArray(manifest.consumers)||Object.keys(manifest.consumers).length!==CONSUMERS.length||!CONSUMERS.every(name=>Object.hasOwn(manifest.consumers,name)))return false;
  for(const name of CONSUMERS){
    const current=consumers[name],recorded=manifest.consumers?.[name];
    if(!current||!recorded)return false;
    if(recorded.sha!==current.sha||recorded.version!==current.version)return false;
    if(recorded.corePin?.sha!==current.corePin?.sha||recorded.corePin?.runtimeDigest!==current.corePin?.runtimeDigest||recorded.corePin?.governanceDigest!==current.corePin?.governanceDigest)return false;
    if(recorded.release?.tag!==current.release?.tag||recorded.release?.tagSha!==current.release?.tagSha||recorded.release?.immutable!==true)return false;
    if(recorded.distribution?.channel!==current.distribution?.channel||distributionIdentity(recorded.distribution)!==distributionIdentity(current.distribution))return false;
    if(ciReceiptIdentity(recorded.ciReceipt)!==ciReceiptIdentity(current.ciReceipt))return false;
  }
  return true;
}
function evaluateFreshness({core,consumers,manifest,validationActive=false}){
  const reasons=[];
  if(!core?.releaseReady)reasons.push(`core:${core?.reason||'release-not-ready'}`);
  for(const name of CONSUMERS){const state=consumers?.[name];if(!state?.ready)reasons.push(`${name}:${state?.reason||'release-or-distribution-not-ready'}`);}
  if(reasons.length)return {ready:false,dispatch:false,reason:reasons.join(',')};
  if(manifestMatches(manifest,{core,consumers}))return {ready:true,dispatch:false,reason:'family-manifest-current'};
  if(validationActive)return {ready:true,dispatch:false,reason:'family-validation-active'};
  return {ready:true,dispatch:true,reason:manifest?'family-manifest-stale':'family-manifest-missing'};
}
async function latestFamilyManifest(core,{token=process.env.GITHUB_TOKEN}={}){
  const releases=await githubJson(`/repos/${OWNER}/${CORE_REPO}/releases?per_page=100`,{token});
  const prefix=`family-manifest-v${core.version}-`;
  const candidates=releases.filter(item=>item?.tag_name?.startsWith(prefix)&&item.draft===false&&item.prerelease===false&&item.immutable===true)
    .sort((a,b)=>Date.parse(b.published_at||b.updated_at||0)-Date.parse(a.published_at||a.updated_at||0));
  for(const release of candidates){
    const asset=(release.assets||[]).find(item=>item.name==='FAMILY_MANIFEST.json');
    const assetUrl=asset?.url||asset?.browser_download_url;
    if(!assetUrl)continue;
    const manifest=await downloadJson(assetUrl,token);
    if(manifest.core?.sha===core.sha&&manifest.core?.runtimeDigest===core.digests?.runtimeDigest&&manifest.core?.governanceDigest===core.digests?.governanceDigest)return manifest;
  }
  return null;
}
async function familyValidationActive(core,{token=process.env.GITHUB_TOKEN}={}){
  const data=await githubJson(`/repos/${OWNER}/${CORE_REPO}/actions/workflows/family-ci.yml/runs?branch=main&per_page=10`,{token});
  const validationSha=core?.headSha||core?.sha;
  return (data.workflow_runs||[]).some(run=>run.head_sha===validationSha&&(run.status==='queued'||run.status==='in_progress'));
}
async function collectState({token=process.env.GITHUB_TOKEN}={}){
  const family=await collectFamilyState({token}),core=family.core,consumers=family.consumers;
  const manifest=core.releaseReady?await latestFamilyManifest(core,{token}):null;
  let decision=evaluateFreshness({core,consumers,manifest});
  if(decision.dispatch)decision=evaluateFreshness({core,consumers,manifest,validationActive:await familyValidationActive(core,{token})});
  return {schemaVersion:Number(contract.familyStatusVersion),registryVersion:Number(registry.schemaVersion),core,consumers,manifestDigest:manifest?.manifestDigest||null,...decision};
}
async function main(){
  const state=await collectState(),json=JSON.stringify(state,null,2),args=process.argv.slice(2),index=args.indexOf('--github-output');
  if(index>=0){
    const target=args[index+1]||process.env.GITHUB_OUTPUT;
    if(!target)throw new Error('--github-output requires a path or GITHUB_OUTPUT.');
    // The runner only needs the local scheduling decision. Remote evidence and
    // explanatory text belong in the JSON report, never its command file.
    fs.appendFileSync(target,state.dispatch===true?'dispatch=true\n':'dispatch=false\n');
  }
  process.stdout.write(`${json}\n`);
}
if(require.main===module)main().catch(error=>{console.error(error.stack||error.message||String(error));process.exitCode=1;});
module.exports={collectState,consumerHeadIsAligned,evaluateFreshness,familyValidationActive,latestFamilyManifest,manifestMatches,releaseIsExact};
