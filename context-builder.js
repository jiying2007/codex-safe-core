'use strict';

const GENERATED_PATTERNS=[/package-lock\.json$/i,/pnpm-lock\.yaml$/i,/yarn\.lock$/i,/\.min\.(js|css)$/i,/^dist\//i,/^build\//i,/^vendor\//i];
const BINARY_EXTENSIONS=new Set(['.png','.jpg','.jpeg','.gif','.webp','.ico','.pdf','.zip','.gz','.xz','.7z','.bin','.so','.dll','.exe','.woff','.woff2']);
function hasBinaryExtension(lower){const dot=lower.lastIndexOf('.');return dot>=0&&BINARY_EXTENSIONS.has(lower.slice(dot));}
function isBinaryPath(filePath){return Boolean(filePath)&&hasBinaryExtension(String(filePath).toLowerCase());}
function classifyPath(filePath){const lower=String(filePath||'').toLowerCase();if(hasBinaryExtension(lower))return'binary';if(GENERATED_PATTERNS.some(pattern=>pattern.test(lower)))return'generated';return'source';}
function clampBudget(value,fallback=512*1024){const number=Number(value);return Number.isFinite(number)?Math.max(4096,Math.min(8*1024*1024,Math.floor(number))):fallback;}
function decodeGitQuotedPath(value){
 const text=String(value??'');
 if(text.includes('\0')||Buffer.from(text,'utf8').toString('utf8')!==text)throw new Error('Invalid Git path text.');
 if(text[0]!== '"')return text;
 if(!text.endsWith('"'))throw new Error('Unterminated Git quoted path.');
 const bytes=[],body=text.slice(1,-1),esc={a:7,t:9,n:10,r:13,b:8,f:12,v:11};
 for(let i=0;i<body.length;i++){
   if(body.charCodeAt(i)===92){
     const oct=body.slice(i+1,i+4);
     if(oct.length===3&&/^[0-7]{3}$/.test(oct)){
       const byte=parseInt(oct,8);if(byte>255)throw new Error('Invalid Git path byte.');
       bytes.push(byte);i+=3;continue;
     }
     const next=body[i+1];
     if(Object.hasOwn(esc,next)){bytes.push(esc[next]);i++;continue;}
     if(next==='"'||next===String.fromCharCode(92)){bytes.push(next.charCodeAt(0));i++;continue;}
     throw new Error('Invalid Git quoted path escape.');
   }
   const symbol=String.fromCodePoint(body.codePointAt(i));
   bytes.push(...Buffer.from(symbol));i+=symbol.length-1;
 }
 const decoded=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.from(bytes));
 if(decoded.includes('\0'))throw new Error('Invalid Git path text: decoded NUL.');
 return decoded;
}
function quoteGitPath(value){
 if(typeof value!=='string'||!value||value.includes('\0'))throw new TypeError('Git path must be a nonempty string without NUL.');
 const bytes=Buffer.from(value,'utf8');
 if(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)!==value)throw new TypeError('Git path contains invalid Unicode.');
 const escapes={7:'\\a',8:'\\b',9:'\\t',10:'\\n',11:'\\v',12:'\\f',13:'\\r',34:'\\"',92:'\\\\'};
 return '"'+Array.from(bytes,byte=>escapes[byte]||(byte<32||byte>=127?'\\'+byte.toString(8).padStart(3,'0'):String.fromCharCode(byte))).join('')+'"';
}
function quotedPathEnd(raw,start=0){
 let cursor=start+1;
 for(;cursor<raw.length;cursor++){
   if(raw.charCodeAt(cursor)===92){cursor++;continue;}
   if(raw[cursor]==='"')return cursor+1;
 }
 return -1;
}
function parseGitDiffHeaderPaths(header){
 const prefix='diff --git ';
 if(!String(header).startsWith(prefix))return null;
 const raw=header.slice(prefix.length);let oldPath,newPath;
 try{
   if(raw[0]==='"'){
     const end=quotedPathEnd(raw);if(end<0||raw[end]!==' ')return null;
     oldPath=decodeGitQuotedPath(raw.slice(0,end));
     const tail=raw.slice(end+1);
     if(tail[0]==='"'&&quotedPathEnd(tail)!==tail.length)return null;
     newPath=decodeGitQuotedPath(tail);
   }else{
     const quotedMarker=' "b/',quoted=raw.lastIndexOf(quotedMarker);
     if(quoted>=0){
       oldPath=raw.slice(0,quoted);const tail=raw.slice(quoted+1);
       if(quotedPathEnd(tail)!==tail.length)return null;
       newPath=decodeGitQuotedPath(tail);
     }else{
       const first=raw.indexOf(' b/');
       if(first<0)return null;
       let selected=first;
       // Common canonical headers have exactly one separator. For ambiguous
       // paths keep the same unique equal-endpoint rule without allocations.
       if(raw.indexOf(' b/',first+1)>=0){
         let equalCount=0;
         for(let index=first;index>=0;index=raw.indexOf(' b/',index+1)){
           if(raw.slice(2,index)===raw.slice(index+3)){selected=index;equalCount++;}
         }
         if(equalCount!==1)return null;
       }
       oldPath=raw.slice(0,selected);newPath=raw.slice(selected+1);
     }
   }
   if(!oldPath.startsWith('a/')||!newPath.startsWith('b/')||oldPath.length===2||newPath.length===2)return null;
   return {old:oldPath.slice(2),new:newPath.slice(2)};
 }catch{return null;}
}
function parseGitFileHeaderPath(line,prefix){
 if(!line.startsWith(prefix))return null;
 const raw=line.slice(prefix.length);let value;
 if(raw[0]==='"'){
   const end=quotedPathEnd(raw);if(end<0||(raw.slice(end)&&!raw.slice(end).startsWith('\t')))throw new Error('Invalid Git file header.');
   value=decodeGitQuotedPath(raw.slice(0,end));
 }else {const tab=raw.indexOf('\t');value=tab<0?raw:raw.slice(0,tab);}
 if(value==='/dev/null')return value;
 const expected=prefix==='--- '?'a/':'b/';
 if(!value.startsWith(expected))throw new Error('Git file header has an unexpected prefix.');
 return value.slice(2);
}
function splitUnifiedDiff(diff){
 const text=String(diff||'');if(!text.trim())return[];
 const starts=[],pattern=/^diff --git /gm;let match;while((match=pattern.exec(text)))starts.push(match.index);
 if(!starts.length)return[{path:'<diff>',text,kind:'source'}];
 const blocks=[],extended=/^(?:rename|copy) (from|to) (.+)$/gm;
 for(let i=0;i<starts.length;i++){
   const block=text.slice(starts[i],starts[i+1]??text.length);
   const headerEnd=block.indexOf('\n'),header=headerEnd<0?block:block.slice(0,headerEnd);
   const paths=parseGitDiffHeaderPaths(header),hunkStart=block.search(/^@@ /m);
   const metadata=hunkStart<0?block:block.slice(0,hunkStart);
   let oldFile=paths?.old,file=paths?.new||'<unknown>';
   // Retain all valid binary evidence seen before a malformed header.
   // Checking a binary extension does not need generated-path regexes.
   let binary=/^(?:GIT binary patch|Binary files .+ and .+ differ)$/m.test(metadata)||
     isBinaryPath(oldFile)||(file!==oldFile&&isBinaryPath(file));
   try{
     extended.lastIndex=0;
     let entry;
     while((entry=extended.exec(metadata))!==null){
       const name=decodeGitQuotedPath(entry[2]);
       if(!name)throw new Error('Empty Git extended path.');
       if(!binary&&name!==oldFile&&name!==file)binary=isBinaryPath(name);
       if(entry[1]==='from')oldFile=name;
       else file=name;
     }
     const minus=/^--- .*$/m.exec(metadata);
     if(minus){
       const name=parseGitFileHeaderPath(minus[0],'--- ');
       if(name!=='/dev/null'){
         if(!binary&&name!==oldFile&&name!==file)binary=isBinaryPath(name);
         oldFile=name;
       }
     }
     const plus=/^\+\+\+ .*$/m.exec(metadata);
     if(plus){
       const name=parseGitFileHeaderPath(plus[0],'+++ ');
       if(name!=='/dev/null'&&!binary&&name!==oldFile&&name!==file)binary=isBinaryPath(name);
       file=name==='/dev/null'?(oldFile||'<deleted>'):name;
     }
   }catch{file='<unknown>';}
   blocks.push({path:file,text:block,kind:binary?'binary':classifyPath(file)});
 }
 return blocks;
}
function byteLength(value){return Buffer.byteLength(String(value||''),'utf8');}
function trimUtf8(value,maxBytes){const buffer=Buffer.from(String(value||''),'utf8');if(buffer.length<=maxBytes)return buffer.toString('utf8');let end=Math.max(0,maxBytes);while(end>0&&(buffer[end]&0xc0)===0x80)end-=1;return buffer.subarray(0,end).toString('utf8');}
function boundSourceBlock(block,budget){const text=String(block||'');if(byteLength(text)<=budget)return{text,truncated:false};const marker='\n@@ ... semantic budget omitted middle of this file ... @@\n',markerBytes=byteLength(marker);if(budget<=markerBytes+256)return{text:trimUtf8(text,budget),truncated:true};const available=budget-markerBytes,headBudget=Math.ceil(available*0.6),tailBudget=Math.floor(available*0.4),buffer=Buffer.from(text,'utf8'),head=trimUtf8(text,headBudget);let start=Math.max(0,buffer.length-tailBudget);while(start<buffer.length&&(buffer[start]&0xc0)===0x80)start+=1;const tail=buffer.subarray(start).toString('utf8');return{text:`${head}${marker}${tail}`,truncated:true};}
function allocateSourceBlocks(blocks,maxBytes){
  if(!blocks.length)return{text:'',truncated:false,included:[],truncatedFiles:[]};
  const budget=Math.max(0,Math.floor(Number(maxBytes)||0));
  if(!budget)return{text:'',truncated:true,included:[],truncatedFiles:blocks.map(block=>block.path)};
  const separator='\n',fullBytes=blocks.reduce((sum,block)=>sum+byteLength(block.text),Math.max(0,blocks.length-1));
  if(fullBytes<=budget)return{text:blocks.map(block=>block.text).join(separator),truncated:false,included:blocks.map(block=>block.path),truncatedFiles:[]};
  // Cap the represented file count before allocating byte slices. Previously
  // a 256-byte minimum per file could overflow a 4-KiB budget by many KiB.
  const minimumUsefulBytes=64,limit=Math.max(1,Math.floor((budget+1)/(minimumUsefulBytes+1)));
  const chosen=blocks.slice(0,Math.min(blocks.length,limit)),available=budget-Math.max(0,chosen.length-1);
  const fairShare=Math.floor(available/chosen.length);
  const allocations=chosen.map(block=>Math.min(byteLength(block.text),fairShare));
  let spare=available-allocations.reduce((sum,value)=>sum+value,0);
  for(let i=0;i<chosen.length&&spare>0;i++){
    const extra=Math.min(spare,Math.max(0,byteLength(chosen[i].text)-allocations[i]));
    allocations[i]+=extra;spare-=extra;
  }
  const output=[],truncatedFiles=blocks.slice(chosen.length).map(block=>block.path);
  for(let i=0;i<chosen.length;i++){
    const bounded=boundSourceBlock(chosen[i].text,allocations[i]);
    output.push(bounded.text);
    if(bounded.truncated)truncatedFiles.push(chosen[i].path);
  }
  const text=output.join(separator);
  if(byteLength(text)>budget)throw new Error('Semantic source allocation exceeded its byte budget.');
  return{text,truncated:truncatedFiles.length>0,included:chosen.map(block=>block.path),truncatedFiles};
}
function boundedInventorySection(label, values, budget) {
 const heading=`${label} (${values.length}):`;
 let text=heading,omitted=0;
 for(const value of values){
  const line='\n- '+String(value);
  const marker=`\n- ... ${omitted+1} more omitted`;
  if(byteLength(text+line+marker)>budget){omitted++;continue;}
  text+=line;
 }
 if(omitted){
  const marker=`\n- ... ${omitted} more omitted`;
  while(byteLength(text+marker)>budget&&text.length>heading.length)text=text.slice(0,text.lastIndexOf('\n'));
  if(byteLength(text+marker)<=budget)text+=marker;
 }
 return {text,omitted};
}
function buildSemanticContext({files=[],diff='',binaryPaths=[],commits=[],maxBytes=512*1024}={}) {
 const budget=clampBudget(maxBytes),diffBlocks=splitUnifiedDiff(diff);
 const paths=files.length?files:diffBlocks.map(block=>block.path).filter(path=>!path.startsWith('<'));
 // binaryPaths lets a caller retain metadata after removing raw binary blocks.
 // It can only demote listed files to metadata, never promote them to source.
 const binaries=new Set(binaryPaths);
 for(const block of diffBlocks)if(block.kind==='binary')binaries.add(block.path);
 const normalizedFiles=Array.from(new Set(paths)).map(file=>({path:file,kind:binaries.has(file)?'binary':classifyPath(file)}));
 const source=normalizedFiles.filter(file=>file.kind==='source');
 const generated=normalizedFiles.filter(file=>file.kind==='generated');
 const binary=normalizedFiles.filter(file=>file.kind==='binary');
 const metadataBudget=Math.min(16*1024,Math.max(256,Math.floor(budget*0.2)));
 const fixed=`Changed files: ${normalizedFiles.length}`;
 let remaining=Math.max(0,metadataBudget-byteLength(fixed+'\n'));
 const sections=[fixed];
 for(const [label,values] of [['Source files',source.map(file=>file.path)],['Generated/lock files, metadata only',generated.map(file=>file.path)],['Binary files, metadata only',binary.map(file=>file.path)]]){
  if(!values.length)continue;
  const section=boundedInventorySection(label,values,remaining);
  sections.push(section.text);
  remaining=Math.max(0,remaining-byteLength(section.text+'\n\n'));
 }
 if(commits.length&&remaining>0)sections.push(boundedInventorySection('Commits',commits.slice(0,50),remaining).text);
 const header=sections.join('\n\n');
 const sourceBlocks=diffBlocks.filter(block=>block.kind==='source'&&!binaries.has(block.path));
 const separator='\n\n--- SOURCE DIFFS ---\n';
 const reserved=byteLength(header+separator),remainingSource=Math.max(0,budget-reserved);
 const bounded=allocateSourceBlocks(sourceBlocks,remainingSource);
 const suffix=bounded.truncatedFiles.length?`\n\n[semantic budget omitted or truncated ${bounded.truncatedFiles.length} source file(s)]`:'';
 const baseText=`${header}${separator}${bounded.text}`;
 const fullText=byteLength(baseText+suffix)<=budget?baseText+suffix:baseText;
 const inventoryBytes=normalizedFiles.reduce((n,file)=>n+byteLength(file.path)+3,0);
 const metadataTruncated=inventoryBytes>metadataBudget;
 const overflow=byteLength(fullText)>budget;
 return Object.freeze({
  text:trimUtf8(fullText,budget),
  truncated:bounded.truncated||overflow||metadataTruncated,
  budgetBytes:budget,
  inputDiffBytes:byteLength(diff),
  sourceFiles:source.map(file=>file.path),
  generatedFiles:generated.map(file=>file.path),
  binaryFiles:binary.map(file=>file.path),
  includedSourceFiles:overflow?[]:bounded.included,
  truncatedSourceFiles:overflow?[...new Set(sourceBlocks.map(block=>block.path))]:bounded.truncatedFiles,
  metadataBudgetBytes:metadataBudget,
  metadataBytes:byteLength(header),
  metadataTruncated
 });
}

// Split oversized hunks on complete diff-line boundaries, without truncating
// changed lines or losing their original old/new line coordinates.
function splitOversizedReviewHunk(block,header,hunk,maxBytes){
 const firstLineEnd=hunk.indexOf('\n'),label=block.path+':hunk_exceeds_budget';
 if(firstLineEnd<0)return{units:[],gaps:[label]};
 const parsed=/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(hunk.slice(0,firstLineEnd));
 if(!parsed)return{units:[],gaps:[block.path+':invalid_hunk_header']};
 const oldStart=Number(parsed[1]),newStart=Number(parsed[3]);
 if(!Number.isSafeInteger(oldStart)||!Number.isSafeInteger(newStart))
   return{units:[],gaps:[block.path+':invalid_hunk_header']};
 const lines=hunk.slice(firstLineEnd+1).split('\n');
 if(lines.at(-1)==='')lines.pop();
 const groups=[];
 for(const line of lines){
   if(line.startsWith('\\')){
     if(!groups.length)return{units:[],gaps:[block.path+':orphan_no_newline_marker']};
     groups.at(-1).lines.push(line);
   }else if(line.startsWith('+')){
     groups.push({lines:[line],old:0,new:1});
   }else if(line.startsWith('-')){
     groups.push({lines:[line],old:1,new:0});
   }else if(line.startsWith(' ')){
     groups.push({lines:[line],old:1,new:1});
   }else return{units:[],gaps:[block.path+':invalid_hunk_line']};
 }
 if(!groups.length)return{units:[],gaps:[block.path+':empty_hunk']};
 let oldCursor=oldStart,newCursor=newStart,pending=[];
 const units=[],gaps=[];
 const encode=items=>{
   const oldCount=items.reduce((n,item)=>n+item.old,0);
   const newCount=items.reduce((n,item)=>n+item.new,0);
   const body=items.flatMap(item=>item.lines).join('\n');
   return header+'@@ -'+oldCursor+','+oldCount+' +'+newCursor+','+newCount+' @@'+parsed[5]+'\n'+body+'\n';
 };
 const advance=items=>{for(const item of items){oldCursor+=item.old;newCursor+=item.new;}};
 const flush=()=>{
   if(!pending.length)return;
   const text=encode(pending);
   units.push({path:block.path,kind:block.kind,text,bytes:byteLength(text)});
   advance(pending);pending=[];
 };
 for(const group of groups){
   if(pending.length&&byteLength(encode([...pending,group]))>maxBytes)flush();
   if(byteLength(encode([group]))>maxBytes){
     gaps.push(label+':old'+oldCursor+':new'+newCursor);
     advance([group]);continue;
   }
   pending.push(group);
 }
 flush();
 return{units,gaps};
}
function splitReviewBlock(block,maxBytes){
 if(byteLength(block.text)<=maxBytes)
   return{units:[{path:block.path,kind:block.kind,text:block.text,bytes:byteLength(block.text)}],gaps:[]};
 const matches=[...block.text.matchAll(/^@@ /gm)];
 if(!matches.length)return{units:[],gaps:[block.path+':block_exceeds_budget']};
 const header=block.text.slice(0,matches[0].index),units=[],gaps=[];
 for(let i=0;i<matches.length;i++){
   const hunk=block.text.slice(matches[i].index,matches[i+1]?.index??block.text.length);
   const text=header+hunk,bytes=byteLength(text);
   if(bytes<=maxBytes){units.push({path:block.path,kind:block.kind,text,bytes});continue;}
   const split=splitOversizedReviewHunk(block,header,hunk,maxBytes);
   units.push(...split.units);gaps.push(...split.gaps);
 }
 return{units,gaps};
}
function buildReviewEvidenceChunks({diff='',maxBytes=512*1024,maxChunks=8,includeKinds=['source']}={}){const budget=clampBudget(maxBytes),chunkLimit=Math.max(1,Math.min(64,Math.floor(Number(maxChunks)||8))),allowed=new Set(includeKinds),blocks=splitUnifiedDiff(diff),units=[],coverageGaps=[],excluded=[];for(const block of blocks){if(!allowed.has(block.kind)){excluded.push({path:block.path,kind:block.kind});continue;}const split=splitReviewBlock(block,budget);units.push(...split.units);coverageGaps.push(...split.gaps);}const chunks=[];let current=[],bytes=0;const flush=()=>{if(!current.length)return;chunks.push(Object.freeze({index:chunks.length,paths:Object.freeze([...new Set(current.map(unit=>unit.path))]),text:current.map(unit=>unit.text).join('\n'),bytes,unitCount:current.length}));current=[];bytes=0;};for(const unit of units){if(current.length&&bytes+unit.bytes+1>budget)flush();if(chunks.length>=chunkLimit){coverageGaps.push(`${unit.path}:chunk_limit`);continue;}bytes+=unit.bytes+(current.length?1:0);current.push(unit);}if(current.length){if(chunks.length<chunkLimit)flush();else for(const unit of current)coverageGaps.push(`${unit.path}:chunk_limit`);}return Object.freeze({chunks:Object.freeze(chunks),complete:coverageGaps.length===0,coverageGaps:Object.freeze([...new Set(coverageGaps)]),excluded:Object.freeze(excluded),budgetBytes:budget,maxChunks:chunkLimit,inputDiffBytes:byteLength(diff),plannedUnits:units.length,scheduledUnits:chunks.reduce((n,chunk)=>n+chunk.unitCount,0)});}

module.exports={quoteGitPath,decodeGitQuotedPath,parseGitDiffHeaderPaths,parseGitFileHeaderPath,classifyPath,clampBudget,splitUnifiedDiff,boundSourceBlock,allocateSourceBlocks,buildSemanticContext,splitReviewBlock,buildReviewEvidenceChunks};
