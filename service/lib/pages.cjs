'use strict';
// 交付网页的隔离预览。服务端从已核验的原稿中找出配套资源，按原稿和各样式表自身的位置解析，
// 改写为编号。浏览器只能索取编号对应的资源，不能提出文件名、地址或目录。
const path=require('node:path');
const {check}=require('./base.cjs');
const {verdict}=require('./versions.cjs');
const {REASONS,explain,extOf,shownName}=require('./delivery.cjs');
const PAGE=2*1024*1024,SHEET=1024*1024,ONE=10*1024*1024,ALL=32*1024*1024,COUNT=120,PACK=2*1024*1024;
const PIC=/\.(?:png|jpe?g|gif|webp|avif|bmp|svg|ico)$/i,FONT=/\.(?:woff2?|ttf|otf)$/i,CSS=/\.css$/i;
const MIME={'.ico':'image/x-icon','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.otf':'font/otf'};
const inlineData=/^data:(?:image\/(?:png|jpe?g|gif|webp|avif|bmp|svg\+xml|x-icon|vnd\.microsoft\.icon)|(?:application|font)\/(?:x-)?(?:font-)?(?:woff2?|ttf|otf|truetype|opentype|sfnt|octet-stream))[;,]/i;
const magic={'.png':b=>b.toString('latin1',1,4)==='PNG','.jpg':b=>b[0]===255&&b[1]===216,'.jpeg':b=>b[0]===255&&b[1]===216,'.gif':b=>b.toString('latin1',0,3)==='GIF','.webp':b=>b.toString('latin1',8,12)==='WEBP','.bmp':b=>b.toString('latin1',0,2)==='BM'};
const named={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:'\u00a0'};
const entities=s=>s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(amp|quot|apos|lt|gt|nbsp));?/gi,(m,h,d,n)=>{const c=h?parseInt(h,16):d?+d:0;return n?named[n.toLowerCase()]:c>0&&c<=0x10ffff?String.fromCodePoint(c):m});
const attr=v=>v.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
const plain=t=>t.replace(/(?:file:\/\/|~?\/(?:Users|private|var|Volumes|tmp|home|Library)\/)[^"'<>`\n)]*/g,'本机文件');
function decode(raw){
 const named=/<meta[^>]{0,200}charset\s*=\s*["']?\s*([\w-]+)/i.exec(raw.toString('latin1',0,4096))?.[1]||/^@charset "([\w-]+)"/.exec(raw.toString('latin1',0,60))?.[1];
 if(/^(?:gb|big5|shift|euc|iso-8859|windows-)/i.test(named||''))try{return new TextDecoder(named).decode(raw)}catch{}
 try{return new TextDecoder('utf-8',{fatal:true}).decode(raw)}catch{return new TextDecoder('gb18030').decode(raw)}
}
class Page{
 // read(file) 会在打开的文件句柄上重新核验归属、位置和版本。
 constructor(f,{inspect,read}){
  this.f=f;this.inspect=inspect;this.read=read;this.dir=path.dirname(f.path);this.peers=new Set(f.peers||[]);
  this.parts=[];this.known=new Map();this.missing=new Map();this.blocked=0;this.changed=0;this.total=0;this.base=null;this.sheets=0;
 }
 miss(p,why){if(this.missing.size<40)this.missing.set(p,{name:shownName(p),reason:why})}
 // 返回本机资源、原样保留的内嵌数据，或空。
 find(raw,dir,types){
  let t=String(raw||'').replace(/[\t\r\n]/g,'').trim();
  if(!t)return null;
  if(t[0]==='#')return {keep:t};
  if(/^data:/i.test(t))return inlineData.test(t)&&t.length<=ONE*1.4?{keep:t}:null;
  if(/^cid:/i.test(t)){this.miss('邮件内嵌图片','邮件内嵌图片不在这份文件里');return null}
  if(/^file:\/\//i.test(t))t=t.replace(/^file:\/\/(?:localhost)?/i,'');
  else if(/^(?:[a-z][a-z0-9+.-]*:|\/\/|\\\\)/i.test(t)){this.blocked++;return null}
  const cut=t.replace(/[?#].*$/,''),list=[];
  for(const x of [t,cut])for(const y of [x,(()=>{try{return decodeURIComponent(x)}catch{return x}})()])if(y&&!/[\u0000-\u001f\\]/.test(y)&&!list.includes(y))list.push(y);
  let why='文件缺失',last=cut;
  for(const x of list){
   const p=path.resolve(dir,x);last=p;
   if(this.known.has(p))return this.known.get(p);
   if(!types.test(p)){why='类型不支持';continue}
   // 只认原稿所在目录之内的文件，或在同一范围内另行交付的文件。
   if(!p.startsWith(this.dir+'/')&&(this.f.strictPage||!this.peers.has(p))){why='不在本次交付范围';break}
   const s=this.inspect(p);
   if(s.reason){if(s.reason!=='gone'){why=s.reason.startsWith('rule:')?explain(s.reason).replace(/。$/,''):s.reason==='sensitive'?'名称涉及敏感资料':s.reason==='link'?'是快捷方式':'不在可读取的位置';break}continue}
   if(s.size>ONE||types===CSS&&s.size>SHEET){why='文件过大';break}
   const part={path:p,size:s.size,signature:s.signature,mime:MIME[path.extname(p).toLowerCase()]||extOf(p)?.mime||'',preview:extOf(p)?.preview||'',late:verdict(s,this.f.at).edited};
   return part;
  }
  this.miss(last,why);return null;
 }
 use(raw,dir,types){
  const x=this.find(raw,dir,types);if(!x)return '';
  if(x.keep)return x.keep;
  if(x.n===undefined){
   if(this.parts.length>=COUNT||this.total+x.size>ALL){this.miss(x.path,'配套资源过多');return ''}
   x.n=this.parts.length;this.parts.push(x);this.known.set(x.path,x);this.total+=x.size;if(x.late)this.changed++;
  }
  return 'orca-res:'+x.n;
 }
 async css(text,dir,depth=0,seen=[]){
  let out='',i=0;const re=/\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|@import\b|@charset[^;]*;|\burl\(|\bimage-set\(/gi;
  const quoted=s=>s.replace(/\\([0-9a-f]{1,6})\s?|\\([\s\S])/gi,(_,h,c)=>h?String.fromCodePoint(Math.min(parseInt(h,16)||0xfffd,0x10ffff)):c==='\n'?'':c);
  const place=/\s*(?:"((?:\\[\s\S]|[^"\\])*)"\s*|'((?:\\[\s\S]|[^'\\])*)'\s*|((?:\\[\s\S]|[^)\\"'])*))\)/y;
  const address=at=>{place.lastIndex=at;const m=place.exec(text);return m&&{value:quoted(m[1]??m[2]??m[3].trim()),end:place.lastIndex}};
  const put=v=>{const r=this.use(v,dir,PIC.test(v.replace(/[?#].*$/,''))||!FONT.test(v.replace(/[?#].*$/,''))?PIC:FONT);return 'url("'+(r||'data:,').replace(/["\\\n]/g,c=>'\\'+c.charCodeAt(0).toString(16)+' ')+'")'};
  for(let m=re.exec(text);m;m=re.exec(text)){
   out+=text.slice(i,m.index);i=re.lastIndex;const k=m[0].toLowerCase();
   if(k.startsWith('/*')){out+=' ';continue}
   if(k.startsWith('@charset'))continue;
   if(k==='url('){const a=address(i);if(!a){out+='url("data:,")';i=text.length}else{out+=put(a.value);i=a.end}re.lastIndex=i;continue}
   if(k==='image-set('){
    const end=text.indexOf(';',i)<0?text.length:text.indexOf(';',i),body=text.slice(i,end),list=[...body.matchAll(/(type\(\s*)?(?:url\(\s*)?["']([^"']+)["']/gi)].filter(x=>!x[1]);
    const depthEnd=(()=>{let d=1;for(let j=0;j<body.length;j++){if(body[j]==='(')d++;if(body[j]===')'&&--d===0)return j+1}return body.length})();
    out+=list.length?put(list[0][2]):'none';i+=depthEnd;re.lastIndex=i;continue;
   }
   if(k==='@import'){
    const end=(()=>{const q=/(?:"[^"]*"|'[^']*'|url\([^)]*\)|[^;"'])*/iy;q.lastIndex=i;q.exec(text);return q.lastIndex})();
    const rule=text.slice(i,end);i=Math.min(text.length,end+1);re.lastIndex=i;
    const a=/^\s*(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)|"([^"]*)"|'([^']*)')\s*([\s\S]*)$/i.exec(rule);
    if(!a)continue;
    const inner=await this.sheet(quoted(a[1]??a[2]??a[3]??a[4]??a[5]),dir,depth+1,seen);
    if(inner==null)continue;
    let cond=a[6].trim(),head='',tail='';
    const layer=/^layer(?:\(\s*([\w.-]+)\s*\))?(?=\s|$)/i.exec(cond);if(layer){head+='@layer '+(layer[1]||'')+'{';tail+='}';cond=cond.slice(layer[0].length).trim()}
    const sup=/^supports\(((?:[^()]|\([^()]*\))*)\)/i.exec(cond);if(sup){head+='@supports ('+sup[1]+'){';tail+='}';cond=cond.slice(sup[0].length).trim()}
    if(cond&&!/[{}<>;]/.test(cond)){head+='@media '+cond+'{';tail+='}'}
    out+=head+inner+tail+'\n';continue;
   }
   out+=m[0];
  }
  return (out+text.slice(i)).replace(/<\/style/gi,'<\\/style');
 }
 async sheet(raw,dir,depth,seen){
  const x=this.find(raw,dir,CSS);
  if(!x||x.keep)return null;
  if(seen.includes(x.path))return null;
  if(depth>5||++this.sheets>40){this.miss(x.path,'样式表层级过多');return null}
  const data=await this.read({...this.f,path:x.path,signature:x.signature,size:x.size,name:path.basename(x.path),preview:'text',mime:'text/plain',trust:'delivery'});
  if(x.late)this.changed++;
  return this.css(decode(data).replace(/^\ufeff/,''),path.dirname(x.path),depth,[...seen,x.path]);
 }
 async build(inlineAssets=false){
  const raw=await this.read(this.f,PAGE);let html=decode(raw).replace(/^\ufeff/,''),out='',i=0,viewport=false;
  check(!html.includes('\0'),409,'file','文件不是可预览的网页，请下载后打开。');
  const base=/<base\b[^>]{0,400}?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(html);
  let home=this.dir,outside=false;
  if(base){const v=entities(base[1]??base[2]??base[3]).trim();if(/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(v)&&!/^file:/i.test(v))outside=true;else if(v){const p=path.resolve(this.dir,v.replace(/^file:\/\/(?:localhost)?/i,''));home=/\/$/.test(v)?p:path.dirname(p)}}
  const at=v=>outside&&!/^(?:data:|#|cid:|[a-z][a-z0-9+.-]*:|\/\/)/i.test(v.trim())?(this.blocked++,''):this.use(v,home,PIC);
  // 只向前扫描一遍。未闭合的标签与注释按浏览器的做法丢弃其后内容。
  const tag=/<!--|<(\/?)([a-zA-Z][^\s\/>]*)/g,close=/["'>]/g;
  const finish=from=>{for(close.lastIndex=from;;){const q=close.exec(html);if(!q)return -1;if(q[0]==='>')return q.index;const e=html.indexOf(q[0],q.index+1);if(e<0)return -1;close.lastIndex=e+1}};
  for(let m=tag.exec(html);m;m=tag.exec(html)){
   out+=html.slice(i,m.index);
   const end=m[2]?finish(tag.lastIndex):html.indexOf('-->',m.index+4);
   if(end<0){i=html.length;break}
   if(m[2])m[3]=html.slice(tag.lastIndex,end);
   i=tag.lastIndex=end+(m[2]?1:3);
   if(!m[2])continue;
   const name=m[2].toLowerCase();
   const raws=/^(?:script|style|xmp|iframe|noembed|noframes|textarea|title|noscript)$/.test(name)&&!m[1];
   let body='';
   if(raws){const end=new RegExp('</'+name+'(?=[\\s/>])','gi');end.lastIndex=i;const e=end.exec(html);body=html.slice(i,e?e.index:html.length);i=e?(html.indexOf('>',e.index)+1||html.length):html.length;tag.lastIndex=i}
   if(['script','noscript','iframe','noembed','noframes','base'].includes(name))continue;
   if(m[1]){out+='</'+name+'>';continue}
   const list=new Map();
   for(const a of m[3].matchAll(/([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/g)){const k=a[1].toLowerCase();if(!list.has(k)&&!/^on/.test(k))list.set(k,entities(a[2]??a[3]??a[4]??''))}
   if(name==='meta'){if(/^viewport$/i.test(list.get('name')||'')&&/width\s*=\s*device-width/i.test(list.get('content')||''))viewport=true;continue}
   if(name==='link'){
    const rel=(list.get('rel')||'').toLowerCase().split(/\s+/);
    if(!rel.includes('stylesheet')||rel.includes('alternate')||list.has('disabled')||outside){if(rel.includes('stylesheet')&&outside)this.blocked++;continue}
    const sheet=await this.sheet(list.get('href'),home,1,[]);
    if(sheet!=null)out+='<style'+(list.get('media')?' media="'+attr(list.get('media'))+'"':'')+'>'+sheet+'</style>';
    continue;
   }
   if(name==='style'){out+='<style'+(list.get('media')?' media="'+attr(list.get('media'))+'"':'')+'>'+await this.css(body,home)+'</style>';continue}
   if(list.has('srcset')){if(name==='img'&&!list.get('src'))list.set('src',list.get('srcset').trim().split(/\s+/)[0]);list.delete('srcset')}
   for(const k of ['src','background','poster','data'])if(list.has(k)){const r=['img','input','image'].includes(name)||k==='background'?at(list.get(k)):'';if(r)list.set(k,r);else{list.delete(k);if(name==='img')list.set('data-orca-lost','')}}
   for(const k of ['href','xlink:href'])if(list.has(k)){
    const v=list.get(k).trim();
    if(name==='a'||name==='area')list.set(k,'#orca-inert');
    else{const r=v[0]==='#'?v:['image','feimage'].includes(name)?at(v):'';if(r)list.set(k,r);else list.delete(k)}
   }
   if(list.has('style'))list.set('style',(await this.css(list.get('style'),home)).trim());
   out+='<'+name;for(const [k,v]of list)if(/^[a-z_:][\w:.-]*$/i.test(k))out+=' '+k+'="'+attr(v)+'"';
   out+=(/\/\s*$/.test(m[3])?'/':'')+'>';
   if(raws)out+=body+'</'+name+'>';
  }
  out+=html.slice(i);
  const parts=this.parts.map(p=>({size:p.size,mime:p.mime}));
  // Include one small set in the authorized HTML response. Never accept
  // client filenames or retain bytes or permissions between requests.
  if(inlineAssets&&this.total<=128*1024){
   for(const [i,p] of this.parts.entries())parts[i].encoded=(await this.readPart(p)).toString('base64');
  }
  return {html:plain(out),viewport,parts,missing:[...this.missing.values()],blocked:this.blocked,changed:this.changed,cut:this.f.size>PAGE};
 }
 // 相邻的小资源合并为一次返回，单次不超过 2 MB，大图单独返回。
 async readPart(p){
  const data=await this.read({...this.f,path:p.path,signature:p.signature,size:p.size,name:path.basename(p.path),preview:p.preview,mime:p.mime,trust:'delivery'});
  const ok=magic[path.extname(p.path).toLowerCase()];
  return !ok||ok(data)?data:Buffer.alloc(data.length);
 }
 async pack(from){
  check(Number.isSafeInteger(from)&&from>=0,400,'input','资源编号无效。');await this.build();check(from<this.parts.length,400,'input','资源编号无效。');
  const list=[];let size=0;
  for(let n=from;n<this.parts.length&&(n===from||size+this.parts[n].size<=PACK);n++){
   const data=await this.readPart(this.parts[n]);list.push(data);size+=data.length;
  }
  return Buffer.concat(list);
 }
}
module.exports={Page,PAGE};
