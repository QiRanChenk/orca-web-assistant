'use strict';
// 压缩包和 Office 文档的内部检查。先按结构确认是哪种文件，再决定哪些内部名称属于标准部件。
// 只看扩展名不算数。拿不准的一律按普通压缩包处理，并说明拦下的是哪类内容。
const {inflateRaw}=require('node:zlib'),{crc32}=require('node:zlib');
const MB=1024*1024,PART=24*MB,TOTAL=96*MB;
const WHY={
 secret:'内含密钥或环境配置文件，已拦截。请让助手去掉后重新提供。',
 content:'文字内容中检测到真实私钥、平台密钥或登录令牌，已拦截。请让助手另存脱敏版本。',
 path:'内含越界路径，已拦截。请让助手重新打包。',
 broken:'文档内部结构不完整或过大，无法核对，已拦截。请让助手重新保存。'
};
const SOFT={macro:{key:'macro',why:'文档含宏'},embed:{key:'embed',why:'文档内嵌了其他文件，无法逐个检查'}};
const ENTITY=[['&lt;','<'],['&gt;','>'],['&quot;','"'],['&apos;',"'"],['&amp;','&']];
const plainText=xml=>ENTITY.reduce((s,[a,b])=>s.replaceAll(a,b),xml.replace(/<\/(?:\w+:)?(?:p|tr|row|si|h|c|table-row)>/g,'\n').replace(/<[^>]*>/g,''));
// 读目录表。任何对不上的地方返回 null，不猜。
async function members(read,size){
 const n=Math.min(size,66000),tail=await read(n,size-n),at=tail.lastIndexOf(Buffer.from('504b0506','hex'));
 if(at<0||at+22>tail.length)return null;
 const count=tail.readUInt16LE(at+10),length=tail.readUInt32LE(at+12),from=tail.readUInt32LE(at+16);
 if(!count||count>8192||length>16*MB||from+length>size)return null;
 const d=await read(length,from),rows=[],seen=new Set();let i=0;
 for(;i+46<=d.length&&d.readUInt32LE(i)===0x02014b50;){
  const k=d.readUInt16LE(i+28),raw=d.subarray(i+46,i+46+k),name=raw.toString('utf8');
  if(!k||seen.has(name.toLowerCase()))return null;seen.add(name.toLowerCase());
  rows.push({name,raw,flag:d.readUInt16LE(i+8),method:d.readUInt16LE(i+10),crc:d.readUInt32LE(i+16),packed:d.readUInt32LE(i+20),size:d.readUInt32LE(i+24),at:d.readUInt32LE(i+42)});
  i+=46+k+d.readUInt16LE(i+30)+d.readUInt16LE(i+32);
 }
 return i===d.length&&rows.length===count?rows:null;
}
async function content(read,size,m,max=PART){
 if(m.flag&1||![0,8].includes(m.method)||m.size>max||m.packed>max+65536||m.at+30+m.raw.length+m.packed>size)return null;
 const h=await read(30+m.raw.length,m.at);
 if(h.readUInt32LE(0)!==0x04034b50||h.readUInt16LE(8)!==m.method||h.readUInt16LE(26)!==m.raw.length||!h.subarray(30).equals(m.raw))return null;
 const start=m.at+30+m.raw.length+h.readUInt16LE(28);if(start+m.packed>size)return null;
 let b=m.packed?await read(m.packed,start):Buffer.alloc(0);
 if(m.method===8)b=await new Promise(ok=>inflateRaw(b,{maxOutputLength:Math.max(1,m.size)},(e,x)=>ok(e?null:x)));
 return b&&b.length===m.size&&(crc32(b)>>>0)===m.crc?b:null;
}
const OOXML={docx:'word',dotx:'word',xlsx:'xl',xltx:'xl',pptx:'ppt',potx:'ppt',ppsx:'ppt'};
const MAIN={word:[/wordprocessingml\.(?:document|template)\.main\+xml/,/^<(?:\w+:)?document[\s/>]/],xl:[/spreadsheetml\.(?:sheet|template)\.main\+xml/,/^<(?:\w+:)?workbook[\s/>]/],ppt:[/presentationml\.(?:presentation|template|slideshow)\.main\+xml/,/^<(?:\w+:)?presentation[\s/>]/]};
const ODF=/^application\/vnd\.oasis\.opendocument\.(?:text|spreadsheet|presentation|graphics)(?:-template)?$/;
const root=xml=>xml.replace(/^\ufeff/,'').replace(/^\s*(?:<\?[\s\S]*?\?>\s*|<!--[\s\S]*?-->\s*)*/,'');
const attr=(tag,k)=>new RegExp('\\s'+k+'\\s*=\\s*["\']([^"\']*)["\']').exec(tag)?.[1]||'';
// 返回 {kind,standard}，standard 只列这种格式里本来就有、又会被普通规则误认的部件。
async function identify(rows,get,ext){
 const by=new Map(rows.map(m=>[m.name,m])),text=async n=>{const b=by.has(n)&&await get(by.get(n));return b?b.toString('utf8'):''};
 const area=OOXML[ext];
 if(area&&by.has('[Content_Types].xml')&&by.has('_rels/.rels')){
  const types=await text('[Content_Types].xml'),rels=await text('_rels/.rels');
  if(!/^<(?:\w+:)?Types[\s>]/.test(root(types))||!/^<(?:\w+:)?Relationships[\s>]/.test(root(rels)))return null;
  const main=(rels.match(/<(?:\w+:)?Relationship\s[^>]*>/g)||[]).filter(t=>/\/officeDocument$/.test(attr(t,'Type'))&&attr(t,'TargetMode')!=='External').map(t=>attr(t,'Target').replace(/^\//,''));
  if(main.length!==1||!main[0].startsWith(area+'/')||!by.has(main[0]))return null;
  const over=(types.match(/<(?:\w+:)?Override\s[^>]*>/g)||[]).find(t=>attr(t,'PartName')==='/'+main[0]),tail=main[0].split('.').at(-1).toLowerCase();
  // 没有逐件声明时，按扩展名的默认声明，Open XML SDK 会这样写。
  const base=over||(types.match(/<(?:\w+:)?Default\s[^>]*>/g)||[]).find(t=>attr(t,'Extension').toLowerCase()===tail),kind=base&&attr(base,'ContentType')||'';
  if(/macroEnabled/i.test(kind))return {macro:true};
  if(!MAIN[area][0].test(kind)||!MAIN[area][1].test(root(await text(main[0]))))return null;
  return {kind:'office',standard:n=>n==='_rels/.rels'||area==='word'&&/^word\/(?:glossary\/)?(?:(?:web)?settings\.xml|_rels\/(?:web)?settings\.xml\.rels)$/i.test(n),
   macro:rows.some(m=>/(?:^|\/)(?:vbaProject\w*\.bin|vbaData\.xml)$|\/(?:macrosheets|dialogsheets)\//i.test(m.name)),
   embed:rows.some(m=>/\/(?:embeddings|activeX|ctrlProps)\/|(?:^|\/)oleObject\d*\.bin$/i.test(m.name))};
 }
 if(/^o[td][tspg]$/.test(ext)&&rows[0]?.name==='mimetype'&&rows[0].method===0&&ODF.test(await text('mimetype'))&&by.has('META-INF/manifest.xml')&&
    /^<(?:\w+:)?document-content[\s/>]/.test(root(await text('content.xml'))))
  return {kind:'office',standard:n=>n==='settings.xml',macro:rows.some(m=>/^(?:Basic|Scripts)\/./.test(m.name)),embed:rows.some(m=>/^(?:Object|ObjectReplacements)\b.*\/./.test(m.name))};
 return null;
}
// 压缩时系统顺带写入的杂项。名称和文件头都对得上才算，__MACOSX 里还要看它对应的原文件名。
async function litter(m,get){
 const base=m.name.split('/').at(-1),mac=/^(.*\/)?__MACOSX\/(.*\/)?\._([^/]+)$/.exec(m.name);
 const magic=async(hex,at=0)=>{const b=m.size<=MB&&await get(m);return !!b&&b.subarray(at,at+hex.length/2).toString('hex')===hex?b:null};
 if(base==='.DS_Store')return await magic('42756431',4)?{as:''}:null;
 if(mac){const b=await magic('00051607');return b?{as:(mac[1]||'')+(mac[2]||'')+mac[3],data:b}:null}
 if(/^thumbs\.db$/i.test(base))return await magic('d0cf11e0a1b11ae1')?{as:''}:null;
 return null;
}
// gate 是统一的文件规则。返回 null 表示目录表读不通，由调用方改查名称。
// never 是固定保护，一遇到就停。soft 是可以单件放行的第一条，记下后继续查完，免得放行时漏掉私钥。
async function inspectArchive(read,size,name,gate){
 const ext=(/\.([a-z0-9]+)$/i.exec(name)?.[1]||'').toLowerCase(),rows=await members(read,size);
 const office=ext in OOXML||/^o[td][tspg]$/.test(ext),where=office?'文档':'压缩包',say=k=>({never:where+WHY[k].replace(/^文档/,''),soft:null});
 // 目录表读不通：办公文档不放行，其余沿用原先的名称检查。
 if(!rows)return office?say('broken'):null;
 let used=0,soft=null;const get=async m=>{if((used+=m.size)>TOTAL)return null;return content(read,size,m)};
 const type=await identify(rows,get,ext),hold=hit=>{soft??={key:hit.key,why:where+'里'+hit.why.replace(/^内容里/,'')}};
 if(type?.macro)soft=SOFT.macro;
 for(const m of rows){
  const n=m.name.normalize('NFKC');
  if(/^(?:\/|[a-z]:)|(?:^|\/)\.\.(?:\/|$)|\\/i.test(n))return say('path');
  if(type?.standard?.(m.name))continue;
  let hit=gate.judge(m.name);
  if(hit?.fixed)return say('secret');
  if(!hit)continue;
  const junk=type?null:await litter(m,get);
  if(junk){
   if(junk.data&&gate.secretText(junk.data.toString('latin1'),false))return say('content');
   hit=junk.as?gate.judge(junk.as):null;
   if(hit?.fixed)return say('secret');
  }
  if(hit)hold(hit);
 }
 if(!type?.kind)return {never:'',soft};
 if(type.embed)soft??=SOFT.embed;
 // 正文在压缩包里是压缩过的，整包扫描看不到，这里逐个解开文字部件再查。
 for(const m of rows){
  if(!/\.(?:xml|rels|vml|txt|rdf|json|html?)$/i.test(m.name))continue;
  const b=await get(m);if(!b)return say('broken');
  const xml=b.toString('utf8'),flat=plainText(xml);
  if(gate.secretText(xml,false)||gate.secretText(flat))return say('content');
  const hit=gate.softText(flat);if(hit&&hit.key!=='public')hold(hit);
 }
 return {never:'',soft};
}
module.exports={inspectArchive};
