'use strict';
// 标准 Office 文档不再误判成含密钥。全部文档在内存中合成。
const assert=require('node:assert/strict'),fs=require('node:fs'),{deflateRawSync,crc32}=require('node:zlib'),{execFileSync}=require('node:child_process');
const {model,start}=require('./model.cjs'),{dir,home}=require('./fixture.cjs');
const cases=[],ok=t=>cases.push(t),D=dir+'文档样本';
function zip(files,{tamper}={}){
 const out=[],cd=[];let at=0;
 for(const [name,body,store]of files){
  const n=Buffer.from(name),b=Buffer.isBuffer(body)?body:Buffer.from(body),z=store?b:deflateRawSync(b),l=Buffer.alloc(30),c=Buffer.alloc(46),m=store?0:8;
  l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(0x800,6);l.writeUInt16LE(m,8);l.writeUInt32LE(crc32(b)>>>0,14);l.writeUInt32LE(z.length,18);l.writeUInt32LE(b.length,22);l.writeUInt16LE(n.length,26);
  c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);l.copy(c,6,4,30);c.writeUInt32LE(at,42);cd.push(c,n);out.push(l,n,z);at+=30+n.length+z.length;
 }
 const d=Buffer.concat(cd),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(files.length,8);e.writeUInt16LE(files.length,10);e.writeUInt32LE(d.length,12);e.writeUInt32LE(at,16);
 return Buffer.concat([...out,d,e]);
}
const X='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n',REL='http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument';
const kinds={docx:['word/document.xml','wordprocessingml.document','<w:document xmlns:w="w"><w:body><w:p><w:r><w:t>',"</w:t></w:r></w:p></w:body></w:document>"],xlsx:['xl/workbook.xml','spreadsheetml.sheet','<workbook xmlns="x"><sheets>','</sheets></workbook>'],pptx:['ppt/presentation.xml','presentationml.presentation','<p:presentation xmlns:p="p"><a:t>','</a:t></p:presentation>']};
function ooxml(ext,{text='六份方案已核对',extra=[],kind,main,rels,drop,types}={}){
 const [part,ct,a,b]=kinds[ext],area=part.split('/')[0];
 return zip([['[Content_Types].xml',types??X+'<Types xmlns="t"><Override PartName="/'+part+'" ContentType="application/vnd.openxmlformats-officedocument.'+(kind||ct)+'.main+xml"/></Types>'],
  ['_rels/.rels',rels??X+'<Relationships xmlns="r"><Relationship Id="rId1" Type="'+REL+'" Target="'+part+'"/></Relationships>'],[part,main??X+a+text+b],
  [area+'/settings.xml',X+'<w:settings xmlns:w="w"/>'],[area+'/_rels/'+part.split('/')[1]+'.rels',X+'<Relationships xmlns="r"/>'],['docProps/core.xml',X+'<c/>'],['docProps/custom.xml',X+'<p>KSOProductBuildVer</p>'],...extra].filter(f=>f[0]!==drop&&!(ext!=='docx'&&/settings\.xml$/.test(f[0]))));
}
const odf=(k,o={})=>zip([['mimetype','application/vnd.oasis.opendocument.'+k,true],['content.xml',X+'<office:document-content xmlns:office="o">正文</office:document-content>'],['settings.xml',X+'<office:document-settings xmlns:office="o"/>'],['META-INF/manifest.xml',X+'<m/>'],...(o.extra||[])]);
const epub=(extra=[])=>zip([['mimetype','application/epub+zip',true],['META-INF/container.xml',X+'<container/>'],['OEBPS/content.opf',X+'<package/>'],['OEBPS/第一章.xhtml','<html/>'],...extra]);
const DS=Buffer.concat([Buffer.from('0000000142756431','hex'),Buffer.alloc(40)]),AD=Buffer.concat([Buffer.from('0005160700020000','hex'),Buffer.alloc(60)]),OLE=Buffer.concat([Buffer.from('d0cf11e0a1b11ae1','hex'),Buffer.alloc(60)]);
const PEM='-----BEGIN RSA PRIVATE '+'KEY-----\nabc';
const good={
 '方案.docx':ooxml('docx'),'报价.xlsx':ooxml('xlsx'),'汇报.pptx':ooxml('pptx'),'模板.dotx':(()=>zip([['[Content_Types].xml',X+'<Types><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml"/></Types>'],['_rels/.rels',X+'<Relationships><Relationship Id="a" Type="'+REL+'" Target="/word/document.xml"/></Relationships>'],['word/document.xml',X+'<w:document/>'],['word/settings.xml',X+'<w:settings/>'],['word/webSettings.xml',X+'<w/>'],['word/glossary/settings.xml',X+'<w/>'],['word/_rels/settings.xml.rels',X+'<Relationships/>']]))(),
 '说明.odt':odf('text'),'表格.ods':odf('spreadsheet'),'幻灯.odp':odf('presentation'),'手册.epub':epub(),
 '素材.zip':zip([['图/甲.png','x'],['图/.DS_Store',DS],['__MACOSX/图/._甲.png',AD],['图/Thumbs.db',OLE]])};
good['默认声明.xlsx']=ooxml('xlsx',{types:'\ufeff'+X+'<Types><Default Extension="xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>'});
const bad={
 '夹带环境.docx':[ooxml('docx',{extra:[['word/.env','A=1']]}),/密钥或环境配置/],'夹带证书.xlsx':[ooxml('xlsx',{extra:[['xl/media/a.pem','x']]}),/密钥或环境配置/],
 '夹带私钥名.docx':[ooxml('docx',{extra:[['word/id_rsa','x']]}),/密钥|敏感/],'正文私钥.docx':[ooxml('docx',{text:PEM}),/文字内容中检测到/],
 '拆开的密码.docx':[ooxml('docx',{text:'pass</w:t></w:r><w:r><w:t>word=demo-value-9988'}),/疑似密码/],'自定义部件.docx':[ooxml('docx',{extra:[['customXml/item1.xml','<a>api_key=demo-value-9988</a>']]}),/疑似密钥/],
 '越界.docx':[ooxml('docx',{extra:[['word/../../a.xml','<a/>']]}),/越界路径/],'宏.docx':[ooxml('docx',{extra:[['word/vbaProject.bin','x']]}),/文档含宏/],
 '宏类型.docx':[ooxml('docx',{types:X+'<Types><Override PartName="/word/document.xml" ContentType="application/vnd.ms-word.document.macroEnabled.main+xml"/></Types>'}),/文档含宏/],
 '嵌入.pptx':[ooxml('pptx',{extra:[['ppt/embeddings/表.xlsx','x']]}),/内嵌了其他文件/],'控件.docx':[ooxml('docx',{extra:[['word/activeX/activeX1.xml','<a/>']]}),/内嵌/],
 '伪装.docx':[zip([['_rels/.rels','x'],['随便.txt','x']]),/隐藏文件/],'缺主件.docx':[ooxml('docx',{drop:'word/document.xml'}),/隐藏文件/],'主件不符.docx':[ooxml('docx',{main:'<html/>'}),/隐藏文件/],
 '类型不符.docx':[ooxml('docx',{kind:'spreadsheetml.sheet'}),/隐藏文件/],'关系外链.docx':[ooxml('docx',{rels:X+'<Relationships><Relationship Type="'+REL+'" Target="word/document.xml" TargetMode="External"/></Relationships>'}),/隐藏文件/],
 '改名.xlsx':[ooxml('docx'),/隐藏文件/],'重名.docx':[ooxml('docx',{extra:[['WORD/Document.xml','x']]}),/结构不完整/],
 '宏.odt':[odf('text',{extra:[['Basic/Standard/a.xml','<a/>']]}),/文档含宏/],'对象.odt':[odf('text',{extra:[['Object 1/content.xml','<a/>']]}),/内嵌/],'假.odt':[zip([['mimetype','text/plain',true],['settings.xml','x']]),/含“settings\.”/],
 '夹带.epub':[epub([['OEBPS/key.pem','x']]),/密钥或环境配置/],'环境.zip':[zip([['a/.env','x']]),/压缩包内含密钥或环境配置/],'隐藏.zip':[zip([['a/.cache','x']]),/隐藏文件/],
 '假杂项.zip':[zip([['.DS_Store','token']]),/隐藏文件/],'假资源.zip':[zip([['__MACOSX/._a.png','x']]),/隐藏文件/],'资源对应密钥.zip':[zip([['__MACOSX/a/._server.pem',AD]]),/密钥或环境配置/],
 '资源含私钥.zip':[zip([['__MACOSX/._a.png',Buffer.concat([AD,Buffer.from(PEM)])]]),/检测到/],'套壳.zip':[zip([['_rels/.rels','x'],['word/settings.xml','x']]),/隐藏文件/]};
async function run(){
 fs.mkdirSync(D+'/全部',{recursive:true,mode:0o700});
 try{fs.writeFileSync(home+'/t.txt','系统生成');execFileSync('/usr/bin/textutil',['-convert','docx','-output',home+'/t.docx',home+'/t.txt']);good['系统生成.docx']=fs.readFileSync(home+'/t.docx')}catch{}
 for(const [n,b]of [...Object.entries(good),...Object.entries(bad).map(([n,[b]])=>[n,b])])fs.writeFileSync(D+'/全部/'+n,b,{mode:0o600});
 fs.writeFileSync(D+'/单件.docx',good['方案.docx'],{mode:0o600});await new Promise(r=>setTimeout(r,40));
 // 一、直接检查：放行字节一致，拦截说明类别。
 const x=model(),a=await start(x),s=a.s,files=s.files,at=Date.now();
 const cert=n=>files.certify(s,x.b,x.c,{path:D+'/全部/'+n,at,mode:'delivery',fallback:true,evidence:['t',n]});
 for(const [n,b]of Object.entries(good)){const f=cert(n);assert(!f.reason,n+f.reason);const r=await files.delivery.serve(f,{offset:0});assert(Buffer.compare(r.data,b)===0,n);ok('放行，字节一致：'+n)}
 for(const [n,[,why]]of Object.entries(bad)){const f=cert(n);if(f.reason){ok('名称即拦下：'+n);continue}await assert.rejects(files.delivery.serve(f,{offset:0}),e=>why.test(e.message)||assert.fail(n+' '+e.message));ok('拦住并说明：'+n)}
 // 二、事项卡片和目录展开。
 const {botItemAskText,BotItemAskSchema}=require('/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/bots/items/bot-item-ask.js'),{botItemQuestionView}=require('/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/bots/items/bot-item-question-view.js');
 const ask=BotItemAskSchema.parse({context:'成品 '+D+'/单件.docx ，全部在 '+D+'/全部 。',questions:[{prompt:'可以吗？',options:[{label:'可以'},{label:'再改'}]}]}),e={id:'e233',kind:'commented',actor:{...x.event.actor},at,data:{ask,text:botItemAskText(ask)}};
 x.events.length=0;x.events.push(e);x.i.question=botItemQuestionView(e.id,e.data,false,{actor:{...e.actor},at});x.i.version++;
 const v=await a.act('item',a.ctx),[one,all]=v.q.refs,get=(file,m={offset:0})=>a.act('file',{...a.ctx,stamp:v.stamp,file,...m});
 assert(Buffer.compare((await get(one.id)).data,good['方案.docx'])===0);ok('事项卡片：下载字节一致');
 let items=[],next=0;while(next!=null){const l=await get(all.browse.id,{view:'list',cursor:next});items.push(...l.items);next=l.next}
 const seen=items.map(f=>f.name);for(const n of Object.keys(good))assert(seen.includes(n),n);for(const n of Object.keys(bad))assert(!seen.includes(n),n);
 assert(Buffer.compare((await get(items.find(f=>f.name==='汇报.pptx').id)).data,good['汇报.pptx'])===0);ok('目录展开：标准文档可下载，有问题的不列出');
 // 三、聊天交付。
 x.bridge.read=async c=>({orcaSessionId:c.id,epoch:'first',state:'done',route:{},submissions:[],items:[{itemId:'m9',sequence:9,revision:1,observedAt:at,turnScope:{kind:'turn',turnItemId:'m8'},body:{kind:'message',role:'assistant',state:'completed',blocks:[{type:'text',text:'已完成：`'+D+'/单件.docx`'}]}}]});
 const chat=await a.act('chat',{bot:a.ctx.bot,chat:a.ctx.chat,epoch:a.ctx.epoch}),row=chat.entries.at(-1),f=row.files[0];assert(f,JSON.stringify(row));
 const got=await a.act('chatFile',{bot:a.ctx.bot,chat:a.ctx.chat,epoch:a.ctx.epoch,message:row.key,file:f.id,offset:0});assert(Buffer.compare(got.data,good['方案.docx'])===0);ok('聊天交付：下载字节一致');
 console.log(JSON.stringify({checks:cases.length,cases},null,1));
}
run().catch(e=>{console.error(e);process.exitCode=1});
