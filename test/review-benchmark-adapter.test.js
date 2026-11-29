'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {normalizeExternalReviewCorpus}=require('../review-benchmark-adapter');
const rev='a'.repeat(40),base='b'.repeat(40),head='c'.repeat(40);
test('ReviewBench golden record imports only adjudicated introduced-by-PR true positives',()=>{
 const golden=[{pr_key:'ROCm_TransferBench_256-1cfd8bd9',
   pr:{repo:'https://github.com/ROCm/TransferBench',base,head},
   findings:[
     {file:'src/c.c',start_line:12,end_line:13,category:'correctness',severity:'high',
       tp_fp:'tp',scope:'introduced-by-pr'},
     {file:'src/c.c',start_line:15,end_line:15,category:'correctness',severity:'medium',
       tp_fp:'fp',scope:'introduced-by-pr'},
     {file:'src/c.c',start_line:21,end_line:21,category:'security',severity:'high',
       tp_fp:'tp',scope:'pre-existing'}
   ]}];
 const x=normalizeExternalReviewCorpus({format:'reviewbench-golden',records:golden,sourceRevision:rev});
 assert.equal(x.eligibleCases,1);assert.equal(x.corpus.cases.length,1);
 assert.equal(x.corpus.cases[0].expected.length,1);
 assert.deepEqual(x.corpus.cases[0].expected[0],{
   file:'src/c.c',line:12,endLine:13,category:'correctness',severity:'high'
 });
 assert.equal(x.freshModelExecution,false);
 assert.equal(x.corpus.cases[0].provenance.groundTruth,'reviewbench-labelled-tp');
});
test('AACR reference comments never silently become adjudicated defects',()=>{
 const records=[{instance_id:'requests-5711',repo:'psf/requests',base_commit:base,head_commit:head,
   reference_comments:[{path:'setup.py',text:'Review comment',side:'right',start_line:46,end_line:46}]}];
 assert.throws(()=>normalizeExternalReviewCorpus({
   format:'aacr-review-instances',records,sourceRevision:rev
 }),/No verified external positives/);
 const approved=normalizeExternalReviewCorpus({format:'aacr-review-instances',
   records,sourceRevision:rev,approval:{'requests-5711':{approved:true,expected:[{
    file:'setup.py',line:46,category:'correctness',severity:'high'
   }]}}});
 assert.equal(approved.corpus.cases[0].expected[0].line,46);
 assert.equal(approved.corpus.cases[0].provenance.groundTruth,'human-approved-aacr-defect');
});
test('unlabeled PR, duplicated ID, invalid path or unknown category cannot fake quality',()=>{
 const records=[
 {pr_key:'A',pr:{repo:'owner/repo',base,head},findings:[]},
 {pr_key:'B',pr:{repo:'owner/repo',base,head},findings:[{
   file:'src/b.c',start_line:5,end_line:5,category:'correctness',severity:'critical',
   tp_fp:'tp',scope:'introduced-by-pr'
 }]}];
 const x=normalizeExternalReviewCorpus({format:'reviewbench-golden',records,sourceRevision:rev});
 assert.equal(x.corpus.cases.length,1);
 assert.deepEqual(x.excluded,[{id:'A',reason:'no_verified_positive_ground_truth'}]);
 assert.throws(()=>normalizeExternalReviewCorpus({
   format:'reviewbench-golden',records:[records[1],records[1]],sourceRevision:rev
 }),/Duplicate/);
 const bad={...records[1],pr_key:'C',findings:[{...records[1].findings[0],file:'../escape.c'}]};
 assert.throws(()=>normalizeExternalReviewCorpus({
   format:'reviewbench-golden',records:[bad],sourceRevision:rev
 }),/Unscoped/);
 assert.throws(()=>normalizeExternalReviewCorpus({
   format:'reviewbench-golden',records,sourceRevision:'main'
 }),/revision/);
});

test('real pinned embedded ReviewBench label projection imports through the existing adapter',()=>{
 const fixture=require('../quality/reviewbench-embedded-development.json');
 assert.equal(fixture.partition,'development');
 assert.equal(fixture.holdout,false);
 assert.equal(fixture.freshModelExecution,false);
 assert.equal(fixture.qualificationAuthority,false);
 assert.equal(new Set(fixture.records.map(r=>r.pr.repo)).size,2);
 const result=normalizeExternalReviewCorpus({format:'reviewbench-golden',sourceRevision:fixture.sourceRevision,records:fixture.records});
 assert.equal(result.eligibleCases,2);
 const labels=result.corpus.cases.flatMap(c=>c.expected);
 assert.equal(labels.length,13);
 assert.equal(labels.filter(x=>x.severity==='high').length,1);
 assert.equal(labels.filter(x=>x.severity==='critical').length,0);
 assert.ok(labels.some(x=>x.sourceCategory==='api-architecture'&&x.category==='api'));
 assert.ok(labels.some(x=>x.sourceCategory==='testing'&&x.category==='test'));
 for(const row of result.corpus.cases){
   assert.match(row.provenance.base,/^[a-f0-9]{40}$/);
   assert.match(row.provenance.head,/^[a-f0-9]{40}$/);
 }
});
test('ReviewBench reliability crosswalk preserves original category and rejects unmapped labels',()=>{
 const r={pr_key:'fixture',pr:{repo:'owner/repo',base,head},findings:[{file:'src/main.c',start_line:2,end_line:2,category:'reliability',severity:'high',tp_fp:'tp',scope:'introduced-by-pr'}]};
 const x=normalizeExternalReviewCorpus({format:'reviewbench-golden',sourceRevision:rev,records:[r]});
 assert.equal(x.corpus.cases[0].expected[0].category,'robustness');
 assert.equal(x.corpus.cases[0].expected[0].sourceCategory,'reliability');
 assert.throws(()=>normalizeExternalReviewCorpus({format:'reviewbench-golden',sourceRevision:rev,records:[{...r,findings:[{...r.findings[0],category:'unmapped-category'}]}]}),/Unsupported/);
});

test('external benchmark snapshots are provenance-bound and cannot qualify model competition',()=>{
 const {verifyExternalReviewBenchmarks}=require('../scripts/verify-external-review-benchmarks');
 const result=verifyExternalReviewBenchmarks();
 assert.equal(result.reviewBench.prs,25);
 assert.equal(result.reviewBench.positiveFindings,308);
 assert.equal(result.reviewBench.highRiskCaseGroups,12);
 assert.equal(result.cloudae.prs,16);
 assert.equal(result.cloudae.rootCauseGroups,6);
 assert.equal(result.cloudae.highRiskRootCauseGroups,5);
 assert.equal(result.embedded.prs,2);
 assert.deepEqual(result.directEndpointObservations,{
   comparedFiles:5,blobHashesVerified:10,overlapBothAlignments:4,
   noOverlapBothAlignments:1,tieSensitiveOverlap:0,unavailableComparisons:0,
   licenseDeferredReferences:2
 });
 assert.deepEqual(result.upstreamAnchorObservations,{
   cases:9,exactPairs:3,mergeBaseMismatchCases:6,rootLicenseEndpointsObserved:18,
   selectedReferences:21,changedLineOverlap:12,noChangedLineOverlap:2,
   unverifiedPairReferences:7,unavailableFileReferences:0
 });
 assert.deepEqual(result.aacr,{
   positiveReferences:196,positiveComments:1506,positiveAssetAcquired:true,
   positiveValidAnchors:1505,positiveInvalidAnchors:1,positiveAiComments:1114,positiveHumanComments:392,
   negativeReferences:155,negativeComments:639,negativeCommentArrays:true,
   negativeNestedPaths:true,negativeNestedLineAnchors:true,
   explicitNegativeFilePathMapping:false,cleanNegativeEligible:false,
   positiveNegativePrOverlap:151,uniqueAacrPrs:200,reviewBenchOverlap:0
 });
 assert.equal(result.uniquePullRequests,43);
 assert.equal(result.distinctRepositories,40);
 assert.equal(result.candidateGroupingUnits,33);
 assert.equal(result.highRiskCandidateGroups,18);
 assert.equal(result.positiveFindingCount,341);
 assert.equal(result.cleanNegativeCases,0);
 assert.equal(result.holdoutCases,0);
 assert.equal(result.independenceVerified,false);
 assert.equal(result.freshModelExecution,false);
 assert.equal(result.competitionQualified,false);
 assert.ok(result.blockers.includes('clean_negative_cases_missing'));
 assert.ok(result.blockers.includes('independent_holdout_missing'));
});

test('external benchmark source ledger rejects revision, asset and PR identity drift',t=>{
 const sourceRoot=path.resolve(__dirname,'..');
 function fixture(){
   const root=fs.mkdtempSync(path.join(os.tmpdir(),'external-benchmark-ledger-'));
   t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
   for(const relative of [
     'package.json',
     'scripts/verify-external-review-benchmarks.js',
     'quality/external-benchmark-sources.json',
     'quality/reviewbench-public-test-development-v1.json',
     'quality/cloudae-cpp-development-v1.json',
     'quality/reviewbench-embedded-development.json',
     'quality/upstream-review-anchor-observations-v1.json'
   ]){
     const destination=path.join(root,relative);
     fs.mkdirSync(path.dirname(destination),{recursive:true});
     fs.copyFileSync(path.join(sourceRoot,relative),destination);
   }
   return root;
 }
 const {verifyExternalReviewBenchmarks}=require('../scripts/verify-external-review-benchmarks');
 const revisionRoot=fixture();
 const ledgerPath=path.join(revisionRoot,'quality/external-benchmark-sources.json');
 const ledger=JSON.parse(fs.readFileSync(ledgerPath,'utf8'));
 ledger.sources.find(x=>x.id==='github-reviewbench-2026').revision='0'.repeat(40);
 fs.writeFileSync(ledgerPath,JSON.stringify(ledger));
 assert.throws(()=>verifyExternalReviewBenchmarks(revisionRoot),/ReviewBench revision/);

 const assetRoot=fixture();
 const reviewPath=path.join(assetRoot,'quality/reviewbench-public-test-development-v1.json');
 const review=JSON.parse(fs.readFileSync(reviewPath,'utf8'));
 review.sourceManifestBlobSha='1'.repeat(40);
 fs.writeFileSync(reviewPath,JSON.stringify(review));
 assert.throws(()=>verifyExternalReviewBenchmarks(assetRoot),/ReviewBench manifest blob/);

 const embeddedRoot=fixture();
 const embeddedPath=path.join(embeddedRoot,'quality/reviewbench-embedded-development.json');
 const embedded=JSON.parse(fs.readFileSync(embeddedPath,'utf8'));
 embedded.sources[0].base='2'.repeat(40);
 fs.writeFileSync(embeddedPath,JSON.stringify(embedded));
 assert.throws(()=>verifyExternalReviewBenchmarks(embeddedRoot),/identity does not match/);

 const aacrRoot=fixture();
 const aacrLedgerPath=path.join(aacrRoot,'quality/external-benchmark-sources.json');
 const aacrLedger=JSON.parse(fs.readFileSync(aacrLedgerPath,'utf8'));
 aacrLedger.sources.find(x=>x.id==='alibaba-aacr-bench-2026').snapshot.imported=true;
 fs.writeFileSync(aacrLedgerPath,JSON.stringify(aacrLedger));
 assert.throws(()=>verifyExternalReviewBenchmarks(aacrRoot),/AACR must remain unimported/);

 const shapeRoot=fixture();
 const shapeLedgerPath=path.join(shapeRoot,'quality/external-benchmark-sources.json');
 const shapeLedger=JSON.parse(fs.readFileSync(shapeLedgerPath,'utf8'));
 shapeLedger.sources.find(x=>x.id==='alibaba-aacr-bench-2026')
   .snapshot.negativeReferenceInspection.explicitTopLevelFileOrPathField=true;
 fs.writeFileSync(shapeLedgerPath,JSON.stringify(shapeLedger));
 assert.throws(()=>verifyExternalReviewBenchmarks(shapeRoot),/AACR negative top-level file\/path mapping/);
 
 const acquiredRoot=fixture();
 const acquiredLedgerPath=path.join(acquiredRoot,'quality/external-benchmark-sources.json');
 const acquiredLedger=JSON.parse(fs.readFileSync(acquiredLedgerPath,'utf8'));
 acquiredLedger.sources.find(x=>x.id==='alibaba-aacr-bench-2026')
   .snapshot.positiveAssetAcquisition.acquired=false;
 fs.writeFileSync(acquiredLedgerPath,JSON.stringify(acquiredLedger));
 assert.throws(()=>verifyExternalReviewBenchmarks(acquiredRoot),/AACR positive blob acquisition/);

 const anchorRoot=fixture();
 const anchorLedgerPath=path.join(anchorRoot,'quality/external-benchmark-sources.json');
 const anchorLedger=JSON.parse(fs.readFileSync(anchorLedgerPath,'utf8'));
 anchorLedger.sources.find(x=>x.id==='alibaba-aacr-bench-2026')
   .snapshot.positiveAssetAcquisition.invalidAnchors=0;
 fs.writeFileSync(anchorLedgerPath,JSON.stringify(anchorLedger));
 assert.throws(()=>verifyExternalReviewBenchmarks(anchorRoot),/AACR positive invalid anchor count/);

 const overlapRoot=fixture();
 const overlapPath=path.join(overlapRoot,'quality/external-benchmark-sources.json');
 const overlapLedger=JSON.parse(fs.readFileSync(overlapPath,'utf8'));
 overlapLedger.sources.find(x=>x.id==='alibaba-aacr-bench-2026')
   .snapshot.negativeReferenceInspection.positiveNegativePrOverlap.intersectionPrs=150;
 fs.writeFileSync(overlapPath,JSON.stringify(overlapLedger));
 assert.throws(()=>verifyExternalReviewBenchmarks(overlapRoot),/AACR positive\/negative PR overlap/);

 const mutations=[
   [value=>{value.directEndpointObservations.records[0].endpoints[0].gitBlobHashVerified=false;},/blob byte verification/],
   [value=>{value.directEndpointObservations.records[0].endpoints[1].ref=value.directEndpointObservations.records[0].base;},/endpoint ref/],
   [value=>{value.directEndpointObservations.records[0].alignment.cells++;},/cell accounting/],
   [value=>{value.directEndpointObservations.records[0].alignment.alignments[0].oldOverlap=[100000];},/invalid overlap coordinates/],
   [value=>{value.directEndpointObservations.restricted[0].sourceAcquired=true;},/restricted acquisition/],
   [value=>{value.directEndpointObservations.records[1].referenceIndex=999;},/unexpected or duplicate reference/],
   [value=>{value.directEndpointObservations.summary.overlapBothAlignments++;},/summary overlapBothAlignments/],
   [value=>{value.directEndpointObservations.qualificationAuthority=true;},/qualificationAuthority/],
   [value=>{value.records[0].rootLicenses[1].ref=value.records[0].base;},/license ref/],
   [value=>{value.records[0].anchors[0].newOverlap.push(100000);},/invalid changed-line overlap/],
   [value=>{value.records.find(r=>r.compare.status==='merge_base_mismatch').anchors[0].status='overlap_observed';},/unverified pair reference/],
   [value=>{value.records[0].anchors.pop();},/reference inventory mismatch/],
   [value=>{value.fileLicensesIndependentlyReviewed=true;},/fileLicensesIndependentlyReviewed/],
   [value=>{value.records[0].source_code='must not retain raw source';},/Raw source\/review payload is forbidden/],
   [value=>{value.summary.changedLineOverlap++;},/summary changedLineOverlap/]
 ];
 for(const [mutate,reason] of mutations){
   const root=fixture(),reportPath=path.join(root,'quality/upstream-review-anchor-observations-v1.json');
   const report=JSON.parse(fs.readFileSync(reportPath,'utf8'));
   mutate(report);fs.writeFileSync(reportPath,JSON.stringify(report));
   assert.throws(()=>verifyExternalReviewBenchmarks(root),reason);
 }
});
