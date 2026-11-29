'use strict';
const fs = require('node:fs');
const path = require('node:path');

const SHA = /^[a-f0-9]{40}$/;
const FORBIDDEN_KEYS = new Set([
  'message', 'body', 'patch', 'diff', 'raw_comment', 'comment',
  'tp_fp_justification', 'severity_justification', 'category_justification',
  'fix_evidence', 'comment_permalink', 'source_code', 'code_content'
]);

function readJson(root, relative) {
  return JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
}
function requireSha(value, label) {
  if (typeof value !== 'string' || !SHA.test(value)) throw new Error('Invalid pinned SHA: ' + label);
}
function requirePath(value, label) {
  const text = String(value || '');
  if (!text || text.length > 1024 || text.startsWith('/') ||
      text.includes(String.fromCharCode(0)) ||
      text.includes(String.fromCharCode(13)) ||
      text.includes(String.fromCharCode(10)) ||
      text.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Unsafe benchmark path: ' + label);
  }
}
function rejectRawPayload(value, label) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => rejectRawPayload(item, label + '[' + index + ']'));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(key.toLowerCase())) throw new Error('Raw source/review payload is forbidden: ' + label + '.' + key);
    rejectRawPayload(child, label + '.' + key);
  }
}
function validateSource(source, label) {
  if (source.partition !== 'development' || source.holdout !== false ||
      source.freshModelExecution !== false || source.qualificationAuthority !== false) {
    throw new Error(label + ' must remain a non-qualifying development snapshot');
  }
  if (source.sourceLicense !== 'MIT' || !String(source.sourceLicenseText || '').startsWith('MIT License')) {
    throw new Error(label + ' is missing its verified MIT license text');
  }
  requireSha(source.sourceRevision, label + '.sourceRevision');
  if (source.sourceCodeRedistributed !== false) throw new Error(label + ' must not redistribute upstream source code');
  rejectRawPayload(source, label);
}
function requireEqual(actual, expected, label) {
  if (actual !== expected) throw new Error('External benchmark provenance mismatch: ' + label);
}
function validateLedgerBinding(ledger, review, cpp, embedded) {
  if (ledger.schemaVersion !== 1 || ledger.kind !== 'external-review-benchmark-source-ledger' ||
      ledger.status !== 'development-only-source-registration') {
    throw new Error('External benchmark source ledger has an unsupported identity');
  }
  const policy = ledger.policy || {};
  for (const key of [
    'noAutomaticHoldout', 'noModelExecution', 'noPromotionAuthority',
    'noCleanNegativeInferenceFromMissingLabels', 'requireExactRepositoryAndDatasetRevision',
    'requireOriginalProjectLicenseReview'
  ]) requireEqual(policy[key], true, 'policy.' + key);

  const sources = ledger.sources || [];
  const sourceById = id => {
    const matches = sources.filter(source => source.id === id);
    if (matches.length !== 1) throw new Error('External benchmark source ledger must contain exactly one ' + id);
    return matches[0];
  };
  const assetByPath = (source, assetPath, label) => {
    const matches = (source.assets || []).filter(asset => asset.path === assetPath);
    if (matches.length !== 1) throw new Error('External benchmark ledger asset missing or duplicated: ' + label);
    return matches[0];
  };
  const reviewSource = sourceById('github-reviewbench-2026');
  requireEqual(reviewSource.repository, review.sourceRepository, 'ReviewBench repository');
  requireEqual(reviewSource.revision, review.sourceRevision, 'ReviewBench revision');
  requireSha(reviewSource.revision, 'ledger ReviewBench revision');
  requireEqual(reviewSource.license.repositoryLicense, review.sourceLicense, 'ReviewBench repository license');
  requireEqual(reviewSource.license.licenseBlobSha, review.sourceLicenseBlobSha, 'ReviewBench license blob');
  requireSha(reviewSource.license.licenseBlobSha, 'ledger ReviewBench license blob');
  const reviewManifest = assetByPath(reviewSource, review.sourceManifestPath, 'ReviewBench manifest');
  requireEqual(reviewManifest.blobSha, review.sourceManifestBlobSha, 'ReviewBench manifest blob');
  requireSha(reviewManifest.blobSha, 'ledger ReviewBench manifest blob');
  requireEqual(reviewManifest.records, review.records.length, 'ReviewBench manifest record count');
  const reviewGolden = assetByPath(reviewSource, 'golden/', 'ReviewBench golden directory');
  requireEqual(typeof reviewGolden.role, 'string', 'ReviewBench golden role');

  const cppSource = sourceById('cloudaeye-c-cpp-review-benchmark');
  requireEqual(cppSource.repository, cpp.sourceRepository, 'CloudAEye repository');
  requireEqual(cppSource.revision, cpp.sourceRevision, 'CloudAEye revision');
  requireSha(cppSource.revision, 'ledger CloudAEye revision');
  requireEqual(cppSource.license.repositoryLicense, cpp.sourceLicense, 'CloudAEye repository license');
  requireEqual(cppSource.license.licenseBlobSha, cpp.sourceLicenseBlobSha, 'CloudAEye license blob');
  requireSha(cppSource.license.licenseBlobSha, 'ledger CloudAEye license blob');
  const cppAsset = assetByPath(cppSource, cpp.sourcePath, 'CloudAEye corpus');
  requireEqual(cppAsset.blobSha, cpp.sourceBlobSha, 'CloudAEye corpus blob');
  requireSha(cppAsset.blobSha, 'ledger CloudAEye corpus blob');
  requireEqual(cppAsset.pullRequests, cpp.records.length, 'CloudAEye PR count');

  const aacrSource = sourceById('alibaba-aacr-bench-2026');
  requireEqual(aacrSource.repository, 'https://github.com/alibaba/aacr-bench', 'AACR repository');
  requireSha(aacrSource.revision, 'AACR revision');
  requireEqual(aacrSource.license.repositoryLicense, 'Apache-2.0', 'AACR repository license');
  requireSha(aacrSource.license.licenseBlobSha, 'AACR license blob');
  const aacrPositive = assetByPath(aacrSource, 'dataset/v1/positive_samples.json', 'AACR positive references');
  const aacrNegative = assetByPath(aacrSource, 'dataset/v1/negative_samples.json', 'AACR negative references');
  requireSha(aacrPositive.blobSha, 'AACR positive asset blob');
  requireSha(aacrNegative.blobSha, 'AACR negative asset blob');
  requireEqual(aacrPositive.records, 196, 'AACR positive reference count');
  requireEqual(aacrNegative.records, 155, 'AACR negative reference count');
  requireEqual(aacrSource.snapshot.imported, false, 'AACR must remain unimported');
  requireEqual(aacrSource.snapshot.partition, 'candidate-only', 'AACR partition');
  requireEqual(aacrSource.snapshot.holdout, false, 'AACR holdout');
  requireEqual(aacrSource.snapshot.note.includes('not imported') && aacrSource.snapshot.note.includes('used for model evaluation'), true, 'AACR evaluation exclusion');
  const positiveAcquisition = aacrSource.snapshot.positiveAssetAcquisition || {};
  requireEqual(positiveAcquisition.attempted, true, 'AACR positive acquisition attempted');
  requireEqual(positiveAcquisition.acquired, true, 'AACR positive blob acquisition');
  requireEqual(positiveAcquisition.method, 'github-git-blob-api', 'AACR positive acquisition method');
  requireEqual(positiveAcquisition.blobSha, aacrPositive.blobSha, 'AACR positive acquisition blob');
  requireEqual(positiveAcquisition.records, aacrPositive.records, 'AACR positive acquisition count');
  requireEqual(positiveAcquisition.contentBytes, 1116722, 'AACR positive content byte count');
  requireEqual(positiveAcquisition.commentRecords, 1506, 'AACR positive comment count');
  requireEqual(positiveAcquisition.uniqueRepositories, 50, 'AACR positive repository count');
  requireEqual(positiveAcquisition.uniquePaths, 633, 'AACR positive path count');
  requireEqual(positiveAcquisition.validAnchors, 1505, 'AACR positive valid anchor count');
  requireEqual(positiveAcquisition.invalidAnchors, 1, 'AACR positive invalid anchor count');
  requireEqual(positiveAcquisition.commentOriginCounts.aiGenerated, 1114, 'AACR AI reference count');
  requireEqual(positiveAcquisition.commentOriginCounts.humanDiscussion, 392, 'AACR human reference count');
  requireEqual(Object.values(positiveAcquisition.languageCounts || {}).reduce((sum, count) => sum + count, 0),
    positiveAcquisition.records, 'AACR positive language distribution');
  requireEqual(Object.values(positiveAcquisition.categoryCounts || {}).reduce((sum, count) => sum + count, 0),
    positiveAcquisition.commentRecords, 'AACR positive category distribution');
  const negativeInspection = aacrSource.snapshot.negativeReferenceInspection || {};
  requireEqual(negativeInspection.inspected, true, 'AACR negative shape inspected');
  requireEqual(negativeInspection.records, aacrNegative.records, 'AACR negative inspected count');
  requireEqual(negativeInspection.commentRecords, 639, 'AACR negative comment count');
  requireEqual(negativeInspection.uniqueRepositories, 49, 'AACR negative repository count');
  requireEqual(negativeInspection.uniquePaths, 375, 'AACR negative path count');
  requireEqual(negativeInspection.validAnchors, 639, 'AACR negative valid anchor count');
  requireEqual(negativeInspection.commentsArrayPresent, true, 'AACR negative comment arrays');
  requireEqual(negativeInspection.nestedCommentPathsPresent, true, 'AACR negative nested paths');
  requireEqual(negativeInspection.nestedCommentLineAnchorsPresent, true, 'AACR negative nested line anchors');
  requireEqual(negativeInspection.explicitTopLevelFileOrPathField, false, 'AACR negative top-level file/path mapping');
  requireEqual(negativeInspection.cleanNegativeEligible, false, 'AACR clean-negative eligibility');
  requireEqual(Object.values(negativeInspection.languageCounts || {}).reduce((sum, count) => sum + count, 0),
    aacrNegative.records, 'AACR negative language distribution');
  requireEqual(Object.values(negativeInspection.commentOriginCounts || {}).reduce((sum, count) => sum + count, 0),
    negativeInspection.commentRecords, 'AACR negative comment-origin distribution');
  const partitionOverlap = negativeInspection.positiveNegativePrOverlap || {};
  requireEqual(partitionOverlap.positiveRows, aacrPositive.records, 'AACR positive PR rows');
  requireEqual(partitionOverlap.negativeRows, aacrNegative.records, 'AACR negative PR rows');
  requireEqual(partitionOverlap.intersectionPrs, 151, 'AACR positive/negative PR overlap');
  requireEqual(partitionOverlap.positiveOnlyPrs, 45, 'AACR positive-only PRs');
  requireEqual(partitionOverlap.negativeOnlyPrs, 4, 'AACR negative-only PRs');
  requireEqual(partitionOverlap.unionPrs, 200, 'AACR unique PR union');
  requireEqual(partitionOverlap.positiveRows + partitionOverlap.negativeRows - partitionOverlap.intersectionPrs,
    partitionOverlap.unionPrs, 'AACR partition overlap arithmetic');
  requireEqual(negativeInspection.reviewBenchOverlap?.reviewBenchManifestRecords, 219, 'ReviewBench manifest PR count');
  requireEqual(negativeInspection.reviewBenchOverlap?.overlappingPrs, 0, 'AACR/ReviewBench PR overlap');

  requireEqual(embedded.sourceRepository, reviewSource.repository, 'embedded ReviewBench repository');
  requireEqual(embedded.sourceRevision, reviewSource.revision, 'embedded ReviewBench revision');
  requireEqual(embedded.sourceLicense, reviewSource.license.repositoryLicense, 'embedded ReviewBench license');
  requireEqual(embedded.sources.length, embedded.records.length, 'embedded source/record count');
  for (const source of embedded.sources) {
    requireSha(source.sourceBlobSha, 'embedded golden blob');
    requireSha(source.base, 'embedded source base');
    requireSha(source.head, 'embedded source head');
    const record = embedded.records.find(item =>
      item.pr && item.pr.repo === source.repo &&
      item.pr.base === source.base && item.pr.head === source.head);
    if (!record) throw new Error('Embedded golden source identity does not match a projected PR record');
    if (!String(source.projectLicenseUrl || '').includes(source.head)) {
      throw new Error('Embedded project license URL is not pinned to the source Head');
    }
  }
  requireEqual(ledger.acceptance.independentHoldoutAvailable, false, 'ledger holdout authority');
  requireEqual(ledger.acceptance.liveModelEvaluationPerformed, false, 'ledger model execution authority');
  requireEqual(ledger.acceptance.tokenOrCostSavingsEstablished, false, 'ledger cost authority');
  requireEqual(ledger.acceptance.embeddedProductionQualificationEstablished, false, 'ledger production qualification');
}
function prNumber(record) {
  if (Number.isSafeInteger(record.pr && record.pr.pr_number) && record.pr.pr_number > 0) return record.pr.pr_number;
  const match = String(record.pr_key || '').match(new RegExp('_([0-9]+)-[a-f0-9]{8}$', 'i'));
  if (match) return Number(match[1]);
  throw new Error('Missing pinned PR number');
}
function validateFinding(finding, label, lineKey, endKey) {
  const file = finding.file || finding.path;
  requirePath(file, label + '.file');
  const line = finding[lineKey];
  const end = finding[endKey] ?? line;
  if (!Number.isSafeInteger(line) || line < 1 || !Number.isSafeInteger(end) || end < line || end - line > 200) {
    throw new Error('Invalid bounded finding range: ' + label);
  }
}
// This metadata-only observation is not a new ground-truth partition. A
// provider three-dot compare is usable for the recorded pair only when its
// merge base is the pinned Base. Never infer an old/new label side or a
// clean negative from the absence of a changed-line overlap.
function verifyUpstreamAnchorObservations(report, cpp, embedded, binding) {
  const label = 'upstream anchor observations';
  requireEqual(report.schemaVersion, 1, label + ' schema');
  requireEqual(report.kind, 'upstream-review-anchor-observations', label + ' kind');
  requireEqual(report.partition, 'development', label + ' partition');
  for (const key of ['sourceCodeRedistributed','fileLicensesIndependentlyReviewed',
    'rootCauseIndependentlyAdjudicated','holdout','freshModelExecution','qualificationAuthority'])
    requireEqual(report[key], false, label + ' ' + key);
  rejectRawPayload(report,label);
  const expected = new Map();
  for (const [source,snapshot] of [['cpp',cpp],['embedded',embedded]]) {
    for (const record of snapshot.records) {
      const indexes = record.findings.flatMap((finding,index) =>
        (source==='cpp' ? ['high','critical'].includes(finding.severity) :
          finding.tp_fp==='tp' && finding.scope==='introduced-by-pr') ? [index] : []);
      if (source==='cpp' && !indexes.length) continue;
      const id=record.id||record.pr_key;
      expected.set(source+':'+id,{record,indexes});
    }
  }
  if(!Array.isArray(report.records))throw new Error(label+' records missing');
  requireEqual(report.records.length, expected.size, label+' case count');
  const counts={cases:report.records.length,exactPairs:0,mergeBaseMismatchCases:0,
    rootLicenseEndpointsObserved:0,selectedReferences:0,changedLineOverlap:0,
    noChangedLineOverlap:0,unverifiedPairReferences:0,unavailableFileReferences:0};
  const seen=new Set();
  for(const row of report.records){
    const key=row.source+':'+row.id,source=expected.get(key);
    if(!source||seen.has(key))throw new Error(label+' unexpected or duplicated case');
    seen.add(key);
    const {record,indexes}=source;
    for(const name of ['repo','base','head'])requireEqual(row[name],record.pr[name],label+' '+key+' '+name);
    requireSha(row.base,label+' Base');requireSha(row.head,label+' Head');
    if(!Array.isArray(row.rootLicenses)||row.rootLicenses.length!==2)throw new Error(label+' root license endpoints missing');
    for(let i=0;i<2;i++){
      const license=row.rootLicenses[i];
      requireEqual(license.ref,i?row.head:row.base,label+' license ref');
      requirePath(license.path,label+' license path');
      if(license.status==='observed'){
        requireSha(license.blobSha,label+' license blob');
        if(!['MIT','Apache-2.0','BSD-family','GPL-family','BUSL-1.1','unclassified'].includes(license.rootLicense))throw new Error(label+' unrecognized root license observation');
        counts.rootLicenseEndpointsObserved++;
      }else if(license.status!=='unavailable'||!['not_found','provider_error'].includes(license.reason)){
        throw new Error(label+' invalid root license observation');
      }
    }
    const compare=row.compare||{};
    const exact=compare.status==='exact_pair';
    if(exact){
      requireEqual(compare.observedBase,row.base,label+' observed Base');
      requireEqual(compare.mergeBase,row.base,label+' merge base');
      requireEqual(compare.observedHead,row.head,label+' observed Head');
      requireEqual(compare.providerStatus,'ahead',label+' compare status');
      if(!Number.isSafeInteger(compare.totalCommits)||compare.totalCommits<1||
         !Number.isSafeInteger(compare.returnedFiles)||compare.returnedFiles<1)throw new Error(label+' invalid exact compare counts');
      counts.exactPairs++;
    }else if(compare.status==='merge_base_mismatch'){
      requireSha(compare.mergeBase,label+' observed merge base');
      if(compare.mergeBase===row.base)throw new Error(label+' false merge-base mismatch');
      counts.mergeBaseMismatchCases++;
    }else if(!['identity_unverified','unavailable'].includes(compare.status)){
      throw new Error(label+' invalid compare observation');
    }
    if(!Array.isArray(row.anchors)||row.anchors.length!==indexes.length)throw new Error(label+' reference inventory mismatch');
    const references=new Set();
    for(const anchor of row.anchors){
      if(!indexes.includes(anchor.index)||references.has(anchor.index))throw new Error(label+' unexpected or duplicate reference');
      references.add(anchor.index);
      const f=record.findings[anchor.index];
      requireEqual(anchor.file,f.file||f.path,label+' reference path');
      requireEqual(anchor.line,f.line??f.start_line,label+' reference start');
      requireEqual(anchor.endLine,f.endLine??f.end_line,label+' reference end');
      requireEqual(anchor.severity,f.severity,label+' reference severity');
      validateFinding(anchor,label,'line','endLine');
      const overlaps=[anchor.oldOverlap,anchor.newOverlap];
      for(const lines of overlaps){
        if(!Array.isArray(lines)||lines.some((n,i)=>!Number.isSafeInteger(n)||n<anchor.line||n>anchor.endLine||(i>0&&n<=lines[i-1])))throw new Error(label+' invalid changed-line overlap');
      }
      const observed=overlaps.some(lines=>lines.length>0);
      counts.selectedReferences++;
      if(!exact){
        requireEqual(anchor.status,compare.status==='unavailable'?'compare_unavailable':'unverified_pair',label+' unverified pair reference');
        if(observed||anchor.observedFile)throw new Error(label+' unverified pair cannot claim changed-line evidence');
        if(anchor.status==='unverified_pair')counts.unverifiedPairReferences++;
        else counts.unavailableFileReferences++;
        continue;
      }
      if(['overlap_observed','no_changed_line_overlap'].includes(anchor.status)){
        requireEqual(anchor.status,observed?'overlap_observed':'no_changed_line_overlap',label+' overlap verdict');
        const file=anchor.observedFile;
        if(!file||!(file.path===anchor.file||file.previousPath===anchor.file))throw new Error(label+' observed file identity mismatch');
        requireSha(file.headBlobSha,label+' observed file blob');
        if(!Number.isSafeInteger(file.additions)||!Number.isSafeInteger(file.deletions)||
           file.additions<anchor.newOverlap.length||file.deletions<anchor.oldOverlap.length)throw new Error(label+' observed file counts invalid');
        if(observed)counts.changedLineOverlap++;else counts.noChangedLineOverlap++;
      }else if(['incomplete_file_evidence','file_not_returned'].includes(anchor.status)){
        if(observed||anchor.observedFile)throw new Error(label+' unavailable file cannot claim changed-line evidence');
        counts.unavailableFileReferences++;
      }else throw new Error(label+' unsupported anchor status');
    }
  }
  requireEqual(binding.path,'quality/upstream-review-anchor-observations-v1.json',label+' ledger path');
  requireEqual(binding.partition,'development',label+' ledger partition');
  requireEqual(binding.qualificationAuthority,false,label+' ledger qualification');
  for(const [key,value] of Object.entries(counts)){
    requireEqual(report.summary?.[key],value,label+' summary '+key);
    requireEqual(binding.summary?.[key],value,label+' ledger summary '+key);
  }
  return Object.freeze(counts);
}

// The direct endpoint audit is an observation, not a second benchmark or
// a license/defect admission mechanism. Keep the original compare result
// even when a separate byte-verified file alignment is available.
function verifyDirectEndpointObservations(report,binding) {
  const label='direct endpoint observations',direct=report.directEndpointObservations||{};
  requireEqual(direct.schemaVersion,1,label+' schema');
  requireEqual(direct.method,'git-blob-byte-verified-bounded-lcs-two-tie-breaks',label+' method');
  requireEqual(direct.maxFileBytes,1048576,label+' byte bound');
  requireEqual(direct.maxAlignmentCells,12000000,label+' cell bound');
  requireEqual(direct.maxMiddleLines,16000,label+' line bound');
  for(const key of ['sourceCodeRedistributed','independentDefectAdjudication','qualificationAuthority','referenceSideDeclared'])
    requireEqual(direct[key],false,label+' '+key);
  requireEqual(direct.fileLicenseHeaderInspectionsOnly,true,label+' license scope');
  const expected=new Map(),restricted=new Map();
  for(const row of report.records){
    if(row.compare.status!=='merge_base_mismatch')continue;
    if(row.rootLicenses.some(license=>license.rootLicense==='BUSL-1.1'))restricted.set(row.id,row);
    else for(const anchor of row.anchors)expected.set(row.id+':'+anchor.index,{row,anchor});
  }
  if(!Array.isArray(direct.records)||direct.records.length!==expected.size||
     !Array.isArray(direct.restricted)||direct.restricted.length!==restricted.size)
    throw new Error(label+' reference inventory mismatch');
  const counts={comparedFiles:direct.records.length,blobHashesVerified:0,
    overlapBothAlignments:0,noOverlapBothAlignments:0,tieSensitiveOverlap:0,
    unavailableComparisons:0,licenseDeferredReferences:0};
  const seen=new Set();
  const integer=(v,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
  for(const row of direct.restricted){
    const original=restricted.get(row.id);
    if(!original||seen.has(row.id))throw new Error(label+' unexpected restricted case');
    seen.add(row.id);
    for(const k of ['repo','base','head'])requireEqual(row[k],original[k],label+' restricted '+k);
    requireEqual(row.rootLicense,'BUSL-1.1',label+' restricted license');
    requireEqual(row.status,'license_review_required',label+' restricted status');
    requireEqual(row.sourceAcquired,false,label+' restricted acquisition');
    if(!Array.isArray(row.referenceIndexes)||JSON.stringify(row.referenceIndexes)!==JSON.stringify(original.anchors.map(a=>a.index)))
      throw new Error(label+' restricted reference inventory mismatch');
    if(row.endpoints||row.alignment)throw new Error(label+' restricted case cannot contain acquired source evidence');
    counts.licenseDeferredReferences+=row.referenceIndexes.length;
  }
  for(const entry of direct.records){
    const key=entry.id+':'+entry.referenceIndex,source=expected.get(key);
    if(!source||seen.has(key))throw new Error(label+' unexpected or duplicate reference');
    seen.add(key);
    for(const k of ['repo','base','head'])requireEqual(entry[k],source.row[k],label+' '+k);
    for(const k of ['file','line','endLine'])requireEqual(entry[k],source.anchor[k],label+' reference '+k);
    if(entry.status==='acquisition_unavailable'){
      if(entry.endpoints||entry.alignment||!['blob_identity_mismatch','bounded_or_provider_failure'].includes(entry.reason))
        throw new Error(label+' invalid acquisition failure');
      counts.unavailableComparisons++;continue;
    }
    if(!Array.isArray(entry.endpoints)||entry.endpoints.length!==2)throw new Error(label+' file endpoints missing');
    for(let i=0;i<2;i++){
      const endpoint=entry.endpoints[i];
      requireEqual(endpoint.ref,i?entry.head:entry.base,label+' endpoint ref');
      requireSha(endpoint.blobSha,label+' endpoint blob');
      requireEqual(endpoint.gitBlobHashVerified,true,label+' blob byte verification');
      requireEqual(endpoint.headerLinesInspected,80,label+' header observation scope');
      if(!['MIT','Apache-2.0','BSD-family','BSD-3-Clause'].includes(endpoint.licenseHeader)||
         !integer(endpoint.bytes,0,direct.maxFileBytes)||!integer(endpoint.lineCount,0,endpoint.bytes))
        throw new Error(label+' invalid endpoint observation');
      counts.blobHashesVerified++;
    }
    const [old,head]=entry.endpoints;
    const a=entry.alignment||{};
    requireEqual(a.status,entry.status,label+' alignment status');
    for(const k of ['commonPrefix','commonSuffix','oldMiddleLines','newMiddleLines','cells'])
      if(!integer(a[k]))throw new Error(label+' invalid alignment dimensions');
    requireEqual(a.commonPrefix+a.commonSuffix+a.oldMiddleLines,old.lineCount,label+' old line accounting');
    requireEqual(a.commonPrefix+a.commonSuffix+a.newMiddleLines,head.lineCount,label+' new line accounting');
    requireEqual(a.cells,(a.oldMiddleLines+1)*(a.newMiddleLines+1),label+' cell accounting');
    if(entry.status==='alignment_bound_exceeded'){
      if(a.alignments||!(a.cells>direct.maxAlignmentCells||a.oldMiddleLines>direct.maxMiddleLines||a.newMiddleLines>direct.maxMiddleLines))
        throw new Error(label+' invalid bound exclusion');
      counts.unavailableComparisons++;continue;
    }
    if(a.cells>direct.maxAlignmentCells||a.oldMiddleLines>direct.maxMiddleLines||a.newMiddleLines>direct.maxMiddleLines||
       !Array.isArray(a.alignments)||a.alignments.length!==2)throw new Error(label+' invalid bounded alignments');
    const hits=[];
    for(let i=0;i<2;i++){
      const alignment=a.alignments[i];
      requireEqual(alignment.tieBreak,i?'insert-first':'delete-first',label+' tie-break order');
      if(!integer(alignment.deletions,0,a.oldMiddleLines)||!integer(alignment.additions,0,a.newMiddleLines))
        throw new Error(label+' invalid edit counts');
      requireEqual(a.oldMiddleLines-alignment.deletions,a.newMiddleLines-alignment.additions,label+' matching line accounting');
      if(i){
        requireEqual(alignment.additions,a.alignments[0].additions,label+' LCS additions');
        requireEqual(alignment.deletions,a.alignments[0].deletions,label+' LCS deletions');
      }
      for(const [lines,total,limit] of [[alignment.oldOverlap,a.oldMiddleLines,alignment.deletions],
          [alignment.newOverlap,a.newMiddleLines,alignment.additions]]){
        if(!Array.isArray(lines)||lines.length>limit||lines.some((n,j)=>
           !integer(n,Math.max(entry.line,a.commonPrefix+1),Math.min(entry.endLine,a.commonPrefix+total))||
           (j>0&&n<=lines[j-1])))throw new Error(label+' invalid overlap coordinates');
      }
      hits.push(alignment.oldOverlap.length+alignment.newOverlap.length>0);
    }
    const status=hits.every(Boolean)?'overlap_both_alignments':hits.some(Boolean)?'tie_sensitive_overlap':'no_overlap_both_alignments';
    requireEqual(entry.status,status,label+' overlap verdict');
    if(status==='overlap_both_alignments')counts.overlapBothAlignments++;
    else if(status==='tie_sensitive_overlap')counts.tieSensitiveOverlap++;
    else counts.noOverlapBothAlignments++;
  }
  for(const [k,v] of Object.entries(counts)){
    requireEqual(direct.summary?.[k],v,label+' summary '+k);
    requireEqual(binding.directEndpointSummary?.[k],v,label+' ledger summary '+k);
  }
  return Object.freeze(counts);
}

function verifyExternalReviewBenchmarks(root = path.resolve(__dirname, '..')) {
  const review = readJson(root, 'quality/reviewbench-public-test-development-v1.json');
  const cpp = readJson(root, 'quality/cloudae-cpp-development-v1.json');
  const embedded = readJson(root, 'quality/reviewbench-embedded-development.json');
  const ledger = readJson(root, 'quality/external-benchmark-sources.json');
  const pkg = readJson(root, 'package.json');
  const upstream = readJson(root, 'quality/upstream-review-anchor-observations-v1.json');

  validateSource(review, 'ReviewBench');
  validateSource(cpp, 'CloudAEye C/C++');
  if (embedded.partition !== 'development' || embedded.holdout !== false ||
      embedded.freshModelExecution !== false || embedded.qualificationAuthority !== false) {
    throw new Error('Embedded ReviewBench fixture must remain development-only');
  }
  if (embedded.sourceLicense !== 'MIT' || !String(embedded.sourceLicenseText || '').startsWith('MIT License')) {
    throw new Error('Embedded ReviewBench fixture is missing its verified MIT license text');
  }
  requireSha(embedded.sourceRevision, 'Embedded ReviewBench source revision');
  rejectRawPayload(embedded, 'Embedded ReviewBench');
  requireSha(review.sourceManifestBlobSha, 'ReviewBench manifest blob');
  requireSha(review.sourceLicenseBlobSha, 'ReviewBench license blob');
  requireSha(cpp.sourceBlobSha, 'CloudAEye corpus blob');
  requireSha(cpp.sourceLicenseBlobSha, 'CloudAEye license blob');
  validateLedgerBinding(ledger, review, cpp, embedded);
  const upstreamAnchorObservations=verifyUpstreamAnchorObservations(upstream,cpp,embedded,ledger.upstreamAnchorObservations||{});
  const directEndpointObservations=verifyDirectEndpointObservations(upstream,ledger.upstreamAnchorObservations||{});
  const aacrSource = ledger.sources.find(source => source.id === 'alibaba-aacr-bench-2026');
  const aacrPositive = aacrSource.assets.find(asset => asset.path === 'dataset/v1/positive_samples.json');
  const aacrNegative = aacrSource.assets.find(asset => asset.path === 'dataset/v1/negative_samples.json');
  const positiveAcquisition = aacrSource.snapshot.positiveAssetAcquisition;
  const aacrInspection = aacrSource.snapshot.negativeReferenceInspection;
  const partitionOverlap = aacrInspection.positiveNegativePrOverlap;
  if (review.snapshotComplete !== true || review.records.length !== 25 || review.sources.length !== 25) {
    throw new Error('ReviewBench snapshot must contain the complete pinned 25-PR public test subset');
  }
  if (cpp.snapshotComplete !== true || cpp.records.length !== 16 || cpp.rootCauseGroupCount !== 6) {
    throw new Error('CloudAEye snapshot must contain the complete pinned 16-PR / 6-group dataset');
  }
  if (embedded.records.length !== 2 || embedded.sources.length !== 2) {
    throw new Error('Embedded development fixture must retain its two source projects');
  }
  for (const source of review.sources.concat(embedded.sources)) {
    requireSha(source.sourceBlobSha, 'ReviewBench source blob');
    requireSha(source.base, 'ReviewBench source base');
    requireSha(source.head, 'ReviewBench source head');
  }
  const packaged = new Set(pkg.files || []);
  for (const file of [
    'quality/reviewbench-public-test-development-v1.json',
    'quality/cloudae-cpp-development-v1.json',
    'quality/upstream-review-anchor-observations-v1.json',
    'scripts/verify-external-review-benchmarks.js'
  ]) {
    if (packaged.has(file)) throw new Error('Research-only benchmark asset must not enter the runtime package: ' + file);
  }

  const prs = new Set();
  const repos = new Set();
  const groups = new Set();
  const highGroups = new Set();
  let positives = 0;
  let falsePositiveReferences = 0;
  let reviewPositive = 0;
  let reviewHigh = 0;
  let reviewFalsePositive = 0;
  let cppPositive = 0;
  let cppHigh = 0;
  let embeddedPositive = 0;
  let embeddedHigh = 0;

  function addPr(record, label, groupIds, findings, lineKey, endKey, positivePredicate, highGroupForFinding) {
    const repo = String(record.pr && record.pr.repo || '');
    const number = prNumber(record);
    const base = String(record.pr && record.pr.base || '');
    const head = String(record.pr && record.pr.head || '');
    if (!repo || !SHA.test(base) || !SHA.test(head)) throw new Error('Incomplete base/head identity: ' + label);
    const key = repo.toLowerCase() + '#' + number;
    if (prs.has(key)) throw new Error('Duplicate PR across benchmark sources: ' + key);
    prs.add(key);
    repos.add(repo.toLowerCase());
    for (const group of groupIds) {
      if (!group) throw new Error('Missing root/case group: ' + label);
      groups.add(group);
    }
    for (const finding of findings) {
      validateFinding(finding, label + ':' + String(finding.file || finding.path), lineKey, endKey);
      if (finding.tp_fp === 'fp') {
        falsePositiveReferences += 1;
        if (label === 'ReviewBench') reviewFalsePositive += 1;
      }
      if (positivePredicate(finding)) {
        positives += 1;
        if (label === 'ReviewBench') reviewPositive += 1;
        if (label === 'CloudAEye') cppPositive += 1;
        if (label === 'Embedded ReviewBench') embeddedPositive += 1;
        if (finding.severity === 'high' || finding.severity === 'critical') {
          const highIds = highGroupForFinding(finding, groupIds);
          for (const group of highIds) highGroups.add(group);
          if (label === 'ReviewBench') reviewHigh += 1;
          if (label === 'CloudAEye') cppHigh += 1;
          if (label === 'Embedded ReviewBench') embeddedHigh += 1;
        }
      }
    }
  }

  for (const record of review.records) {
    addPr(record, 'ReviewBench', [record.caseGroup], record.findings, 'start_line', 'end_line',
      finding => finding.tp_fp === 'tp' && finding.scope === 'introduced-by-pr',
      () => [record.caseGroup]);
  }
  for (const record of cpp.records) {
    const groupIds = (record.rootCauseGroups || []).map(group => 'cloudae:' + group);
    addPr(record, 'CloudAEye', groupIds, record.findings, 'line', 'endLine', () => true,
      finding => finding.rootCauseGroup ? ['cloudae:' + finding.rootCauseGroup] : []);
  }
  for (const record of embedded.records) {
    const number = prNumber(record);
    const group = 'embedded:' + String(record.pr.repo).toLowerCase() + '#' + number;
    addPr(record, 'Embedded ReviewBench', [group], record.findings, 'start_line', 'end_line',
      finding => finding.tp_fp === 'tp' && finding.scope === 'introduced-by-pr',
      () => [group]);
  }

  const reviewHighGroups = new Set(review.records.filter(record =>
    record.findings.some(f => f.tp_fp === 'tp' && f.scope === 'introduced-by-pr' &&
      (f.severity === 'high' || f.severity === 'critical'))).map(record => record.caseGroup));
  const cppGroups = new Set(cpp.records.flatMap(record => record.rootCauseGroups || []));
  const cppHighGroups = new Set(cpp.records.flatMap(record => record.findings
    .filter(f => f.severity === 'high' || f.severity === 'critical')
    .map(f => 'cloudae:' + f.rootCauseGroup)));
  const embeddedHighGroups = new Set(embedded.records.filter(record =>
    record.findings.some(f => f.tp_fp === 'tp' && f.scope === 'introduced-by-pr' &&
      (f.severity === 'high' || f.severity === 'critical'))).map(record => {
        const number = prNumber(record);
        return 'embedded:' + String(record.pr.repo).toLowerCase() + '#' + number;
      }));

  if (reviewPositive !== review.positiveFindingCount || reviewFalsePositive !== review.falsePositiveReferenceCount ||
      reviewHighGroups.size !== review.highRiskCaseGroups) {
    throw new Error('ReviewBench snapshot metadata does not match its labels');
  }
  if (cppPositive !== cpp.positiveFindingCount || cppGroups.size !== cpp.rootCauseGroupCount ||
      cppHighGroups.size !== cpp.highRiskRootCauseGroups) {
    throw new Error('CloudAEye snapshot metadata does not match its labels');
  }
  if (reviewHigh !== review.records.reduce((sum, record) => sum + record.findings.filter(f =>
      f.tp_fp === 'tp' && f.scope === 'introduced-by-pr' && (f.severity === 'high' || f.severity === 'critical')).length, 0)) {
    throw new Error('ReviewBench high-severity finding count mismatch');
  }
  if (cppHigh !== cpp.records.reduce((sum, record) => sum + record.findings.filter(f =>
      f.severity === 'high' || f.severity === 'critical').length, 0)) {
    throw new Error('CloudAEye high-severity finding count mismatch');
  }
  if (embeddedHigh !== embedded.records.reduce((sum, record) => sum + record.findings.filter(f =>
      f.tp_fp === 'tp' && f.scope === 'introduced-by-pr' && (f.severity === 'high' || f.severity === 'critical')).length, 0)) {
    throw new Error('Embedded high-severity finding count mismatch');
  }
  const expectedHighGroups = new Set([...reviewHighGroups, ...cppHighGroups, ...embeddedHighGroups]);
  if (expectedHighGroups.size !== highGroups.size) throw new Error('High-risk grouping projection mismatch');

  const cleanNegativeCases = Number(review.cleanNegativeCases || 0) +
    Number(cpp.cleanNegativeCases || 0) + Number(embedded.cleanNegativeCases || 0);
  const holdoutCases = [review, cpp, embedded].reduce((sum, source) =>
    sum + source.records.filter(record => record.holdout === true).length, 0);
  const independenceVerified = review.rootCauseIndependenceVerified === true &&
    cpp.rootCauseIndependenceVerified === true && embedded.rootCauseIndependenceVerified === true;
  const freshModelExecution = review.freshModelExecution === true &&
    cpp.freshModelExecution === true && embedded.freshModelExecution === true;
  const derivedSummary = {
    uniquePullRequests: prs.size,
    distinctRepositories: repos.size,
    candidateGroupingUnits: groups.size,
    highRiskCandidateGroups: highGroups.size,
    cleanNegativeCases,
    blindHoldoutCases: holdoutCases,
    independentRootCauseAdjudication: independenceVerified,
    freshModelExecution
  };
  for (const [key, value] of Object.entries(derivedSummary)) {
    requireEqual(ledger.executionSummary && ledger.executionSummary[key], value, 'executionSummary.' + key);
  }
  const blockers = [];
  if (!independenceVerified) blockers.push('root_cause_independence_not_independently_adjudicated');
  if (cleanNegativeCases < 1) blockers.push('clean_negative_cases_missing');
  if (holdoutCases < 1) blockers.push('independent_holdout_missing');
  if (!freshModelExecution) blockers.push('fresh_model_execution_missing');
  if (review.upstreamProjectLicensesVerified !== true || cpp.upstreamProjectLicensesVerified !== true) {
    blockers.push('upstream_project_license_review_required_before_source_acquisition');
  }
  return Object.freeze({
    reviewBench: Object.freeze({prs: review.records.length, positiveFindings: reviewPositive,
      falsePositiveReferences: review.falsePositiveReferenceCount, highRiskCaseGroups: reviewHighGroups.size}),
    cloudae: Object.freeze({prs: cpp.records.length, findings: cppPositive,
      rootCauseGroups: cppGroups.size, highRiskRootCauseGroups: cppHighGroups.size}),
    embedded: Object.freeze({prs: embedded.records.length, positiveFindings: embeddedPositive,
      highRiskCaseGroups: embeddedHighGroups.size}),
    aacr: Object.freeze({positiveReferences: aacrPositive.records, positiveComments: positiveAcquisition.commentRecords,
      positiveAssetAcquired: positiveAcquisition.acquired, positiveValidAnchors: positiveAcquisition.validAnchors,
      positiveInvalidAnchors: positiveAcquisition.invalidAnchors, positiveAiComments: positiveAcquisition.commentOriginCounts.aiGenerated,
      positiveHumanComments: positiveAcquisition.commentOriginCounts.humanDiscussion,
      negativeReferences: aacrNegative.records, negativeComments: aacrInspection.commentRecords,
      negativeCommentArrays: aacrInspection.commentsArrayPresent,
      negativeNestedPaths: aacrInspection.nestedCommentPathsPresent,
      negativeNestedLineAnchors: aacrInspection.nestedCommentLineAnchorsPresent,
      explicitNegativeFilePathMapping: aacrInspection.explicitTopLevelFileOrPathField,
      cleanNegativeEligible: aacrInspection.cleanNegativeEligible,
      positiveNegativePrOverlap: partitionOverlap.intersectionPrs,
      uniqueAacrPrs: partitionOverlap.unionPrs,
      reviewBenchOverlap: aacrInspection.reviewBenchOverlap.overlappingPrs}),
    upstreamAnchorObservations,
    directEndpointObservations,
    uniquePullRequests: prs.size,
    distinctRepositories: repos.size,
    candidateGroupingUnits: groups.size,
    highRiskCandidateGroups: highGroups.size,
    positiveFindingCount: positives,
    falsePositiveReferenceCount: falsePositiveReferences,
    cleanNegativeCases,
    holdoutCases,
    independenceVerified,
    freshModelExecution,
    competitionQualified: blockers.length === 0,
    blockers: Object.freeze(blockers)
  });
}
if (require.main === module) {
  try { process.stdout.write(JSON.stringify(verifyExternalReviewBenchmarks(), null, 2) + String.fromCharCode(10)); }
  catch (error) { console.error(error.stack || error.message || String(error)); process.exitCode = 2; }
}
module.exports = Object.freeze({ verifyExternalReviewBenchmarks });
