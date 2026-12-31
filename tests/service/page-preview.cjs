'use strict';
// 用法 node page-preview.cjs <Service 目录> <menu|connector>。合成网页与资源，核对资源解析和授权边界。
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict');
const root=path.resolve(process.argv[2]),home=fs.mkdtempSync('/private/tmp/och-page-');process.env.HOME=home;require(path.join(root,'deployment.cjs')).bind(process.argv[3]||'menu');
const lib=n=>require(path.join(root,'lib',n+'.cjs')),{PRIVATE}=lib('base');fs.mkdirSync(PRIVATE,{recursive:true,mode:0o700});
const {Files}=lib('files'),{Session}=lib('core'),{ReplyBook}=lib('replies'),uuid=()=>crypto.randomUUID(),wait=ms=>new Promise(r=>setTimeout(r,ms));
const write=(p,b)=>{fs.mkdirSync(path.dirname(p),{recursive:true,mode:0o700});fs.writeFileSync(p,b,{mode:0o600});return p};
const png=n=>Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(40+n,n&255)]);const done=[];const ok=(n,v=true)=>{assert(v,n);done.push(n)};
async function main(){
 const b={id:uuid(),name:'设计助手',icon:'design'},c={id:uuid(),title:'甲',home:true,at:1},o={id:uuid(),title:'乙',at:1},history={[c.id]:[],[o.id]:[]};const uid='it_'+uuid(),items=[],events=[];
 const bridge={status:async()=>{},bots:async()=>[b],chats:async()=>structuredClone([c,o]),items:async()=>structuredClone(items),detail:async()=>structuredClone({item:items[0],events}),wait:async()=>({}),read:async x=>structuredClone({orcaSessionId:x.id,epoch:'e',items:history[x.id],state:'done'})};
 const say=(x,t)=>history[x.id].push({itemId:uuid(),revision:1,observedAt:Date.now(),body:{kind:'message',role:'assistant',blocks:[{type:'text',text:t}]}});
 const files=new Files({home,base:PRIVATE}),s=new Session({bridge,files,until:Date.now()+3.6e6,ledger:new ReplyBook(PRIVATE)}),act=(action,p={})=>s.act({...p,action,human:true});
 const cat=await act('catalog'),snap=await act('grantBots',{save:true,keys:cat.bots.map(x=>x.key)}),ctx=x=>({bot:snap.bots[0].key,chat:snap.bots[0].chats.find(y=>y.title===x.title).key,epoch:snap.epoch});
 const D=home+'/Documents/项目/交付 稿',open=async(html,name='页.html',extra='')=>{write(D+'/'+name,html);await wait(12);say(c,`[页](<${D}/${name}>)${extra}`);const e=(await act('chat',ctx(c))).entries.at(-1),f=e.files.find(f=>f.name===name),ask=p=>act('chatFile',{...ctx(c),message:e.key,file:f.id,...p});return {e,f,ask,page:await ask({view:'html'})}};
 const A=png(1),B=png(2),C=png(3),F=png(4);write(D+'/图/甲 图.png',A);write(D+'/图/乙(1).png',B);write(D+'/样式/主.css','@import url("分/次.css") screen and (min-width:1px);.a{background:url(../图/甲%20图.png)}/* url(不算.png) */.b{content:"url(不算.png)"}');write(D+'/样式/分/次.css','.c{background:url("../../图/乙(1).png")}@import "../主.css";');
 let r=await open(`<img src="图/%E7%94%B2%20%E5%9B%BE.png?v=2"><img src='./图/乙(1).png'><img src="图/甲 图.png"><link rel=stylesheet href=样式/主.css media=screen><div style="background-image:url('图/甲 图.png')">x</div><td background=图/甲&#32;图.png>`);
 ok('相对路径、子目录、中文、空格、括号、编码、查询串和各样式表自身位置',r.page.parts.length===2&&r.page.missing.length===0&&(r.page.html.match(/orca-res:0/g)||[]).length===5&&(r.page.html.match(/orca-res:1/g)||[]).length===2);
 ok('导入样式保留媒体条件，循环导入终止，字符串和注释不当作资源',/@media screen and \(min-width:1px\)\{/.test(r.page.html)&&r.page.html.includes('media="screen"')&&r.page.html.includes('content:"url(不算.png)"'));
 ok('不含路径和标签地址',!r.page.html.includes('Documents')&&!r.page.html.includes('图/')&&!JSON.stringify(r.page).includes(home));
 const pack=(await r.ask({view:'pack',from:0})).data;ok('资源按编号合并返回且逐字节一致',pack.equals(Buffer.concat([A,B]))&&(await r.ask({view:'pack',from:1})).data.equals(B));
 for(const p of [{from:-1},{from:2},{from:'0'},{from:0,path:D+'/图/甲 图.png'},{from:0,name:'甲 图.png'},{from:0,url:'x'}])await assert.rejects(r.ask({view:'pack',...p}));ok('只接受有效编号，不接受路径、名称或地址');
 // 边界
 const out=write(home+'/Documents/项目/上级.png',C),other=write(home+'/Documents/别处/图.png',C);write(D+'/图/身份证.png',C);write(D+'/图/.隐藏.png',C);write(D+'/图/说明.txt','x');fs.symlinkSync(out,D+'/图/快捷.png');fs.symlinkSync(home+'/Documents/别处',D+'/目录链接');fs.linkSync(out,D+'/图/硬链.png');fs.mkdirSync(D+'/图/夹.png');
 const bad=['../上级.png',other,'file://'+other,'图/身份证.png','图/.隐藏.png','图/说明.txt','图/快捷.png','目录链接/图.png','图/硬链.png','图/夹.png','图/没有.png','/etc/passwd','../../../../../etc/hosts.png','图/../../上级.png','cid:abc'];
 r=await open(bad.map(x=>`<img src="${x}">`).join('')+'<img src="~/x.png"><img src="图\\甲 图.png">','边界.html');
 ok('越界、绝对路径、链接、硬链、隐藏、敏感、类型不符和缺失一律不取',r.page.parts.length===0&&r.page.missing.length>=13&&!JSON.stringify(r.page).includes(home)&&!r.page.missing.some(m=>m.name.includes('身份证')));await assert.rejects(r.ask({view:'pack',from:0}));
 fs.unlinkSync(D+'/图/硬链.png');r=await open('<img src="../上级.png">','配套.html',` [图](<${out}>)`);ok('上级文件只有另行交付时才可用',r.page.parts.length===1&&(await r.ask({view:'pack',from:0})).data.equals(C));
 say(o,`[图](<${other}>)`);r=await open('<img src="../../别处/图.png">','隔离.html');ok('其他会话的交付不能借用',r.page.parts.length===0);
 r=await open(`<img src="https://x.invalid/a.png"><img src="//x.invalid/b"><link rel=stylesheet href="http://x.invalid/c.css"><style>@import "https://x.invalid/d.css";p{background:url(https://x.invalid/e.png)}</style><script>1</script><iframe src=x></iframe><a href="file://${home}/x">a</a><img src="data:text/html,x"><img src="data:image/png;base64,AAAA">`,'外链.html');
 ok('网上资源计数并剔除，内嵌图保留',r.page.blocked===5&&!r.page.html.includes('x.invalid')&&!r.page.html.includes('<script')&&!r.page.html.includes('iframe')&&r.page.html.includes('data:image/png;base64,AAAA')&&!r.page.html.includes('data:text/html')&&!r.page.html.includes(home));
 r=await open('<base href="图/"><img src="甲 图.png">','基准.html');ok('遵循相对 base',r.page.parts.length===1);r=await open('<base href="https://x.invalid/"><img src="图/甲 图.png">','外基准.html');ok('外部 base 不回落到本机文件',r.page.parts.length===0&&r.page.blocked===1);
 r=await open(Buffer.concat([Buffer.from('<meta charset=gbk><p>'),Buffer.from('d6d0cec4','hex'),Buffer.from('</p><meta name=viewport content="width=device-width">')]),'编码.html');ok('按声明编码读取并识别手机版式',r.page.html.includes('中文')&&r.page.viewport===true);
 write(D+'/图/伪.png','not an image');r=await open('<img src="图/伪.png">','伪图.html');ok('内容与类型不符的图片不返回内容',(await r.ask({view:'pack',from:0})).data.every(x=>x===0));
 write(D+'/样式/密.css','.a{} /* api_'+'key: "abcdefgh12345678" */');r=await open('<link rel=stylesheet href="样式/密.css">','样式拦截.html').catch(e=>e);ok('样式表含密钥时拦截',r.code==='file');
 for(let i=0;i<5;i++)write(D+`/大/${i}.png`,png(1.5e6));r=await open([0,1,2,3,4].map(i=>`<img src="大/${i}.png">`).join(''),'大图.html');ok('大资源分次返回',(await r.ask({view:'pack',from:0})).data.length===r.page.parts[0].size&&r.page.parts.length===5);
 // 变化与撤权
 r=await open('<img src="图/甲 图.png">','变化.html');await wait(12);write(D+'/图/甲 图.png',F);r.page=await r.ask({view:'html'});ok('配套资源在交付后更新时如实说明',r.page.changed===1);write(D+'/变化.html','<p>新稿</p>');await assert.rejects(r.ask({view:'html'}));ok('原稿被改写后旧交付不再预览');
 // 事项中的网页
 const note=write(D+'/事项页.html','<img src="图/乙(1).png">');await wait(12);const actor={kind:'bot',botId:b.id,chatId:c.id},t=Date.now();items.push({uid,number:3,version:1,owner:{botId:b.id},chat:{id:c.id,kind:'home'},madeBy:{botId:b.id,chatId:c.id},title:'事项',status:'working',updatedAt:t,links:[]});events.push({id:'e1',kind:'commented',at:t,actor,data:{text:`[页](<${note}>)`}});
 const it=(await act('snapshot')).bots[0].items[0],iv=await act('item',{...ctx(c),item:it.key}),q=p=>act('file',{...ctx(c),item:it.key,stamp:iv.stamp,file:iv.files[0].id,...p});ok('事项中的网页同样支持',(await q({view:'html'})).parts.length===1&&(await q({view:'pack',from:0})).data.equals(B));
 r=await open('<img src="图/乙(1).png">','撤权.html');await act('grantBots',{save:true,keys:[]});await assert.rejects(r.ask({view:'pack',from:0}));s.close();await assert.rejects(r.ask({view:'html'}),e=>e.code==='expired');ok('撤权和退出后资源立即不可取');
 // 解析耗时
 const {Page}=lib('pages');let worst=0;for(const x of ['<'.repeat(4e5),'<a '.repeat(2e5),'<a "'.repeat(2e5),'<style>'+'url('.repeat(3e5),'<style>'+'@import '.repeat(2e5),'<style>'+'image-set('.repeat(1e5),'<p style="'+'a:url(x);'.repeat(1e5)+'">','<!--'.repeat(3e5),'<a b="'+'&#1'.repeat(3e5)+'">']){const z=Buffer.from(x),pg=new Page({path:D+'/x.html',size:z.length,at:0},{inspect:()=>({reason:'gone'}),read:async()=>z}),t0=Date.now();await pg.build();worst=Math.max(worst,Date.now()-t0)}
 ok('异常输入不拖住服务',worst<1500);console.log(JSON.stringify({入口:process.argv[3]||'menu',通过:done.length,最慢解析毫秒:worst,项目:done},null,1));
}
main().catch(e=>{console.error('通过',done.length,'最后',done.at(-1),e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true}));
