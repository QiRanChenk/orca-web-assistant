'use strict';
// 只用临时目录中的合成文件，核对位置规则。
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]),{Locator}=require(root+'/lib/delivery.cjs');
const home=fs.mkdtempSync('/private/tmp/och139-'),base=home+'/Library/Application Support/Orca 网页助手外网/state',l=new Locator(home,base);
const put=p=>{fs.mkdirSync(path.dirname(p),{recursive:true,mode:0o700});fs.writeFileSync(p,'合成样例',{mode:0o600});return p};
const no={
 '本机账密目录':'Documents/本地凭据/n.txt','私钥目录':'Documents/本地凭据/key_pem/a.txt','密钥文件名':'Documents/项目/id_rsa.txt','账号文件名':'Documents/项目/账号.txt','令牌文件名':'Documents/项目/token.txt',
 '配置目录':'Documents/项目/config/app.json','中文配置目录':'Documents/项目/配置/说明.txt','大写配置目录':'Documents/项目/Config/a.md','配置文件':'Documents/项目/config.json','设置文件':'Documents/项目/settings.json','环境文件':'Documents/项目/.env.txt',
 '基础设施工程':'Documents/Projects/example-infra/host/说明.md','外网部署工程':'Documents/Projects/private-entry/remote.py','运行数据目录':'Documents/项目/运行数据/a.csv',
 '外网运行资料':'Library/Application Support/Orca 网页助手外网/state/a.txt','外网转接资料':'Library/Application Support/Orca 网页助手外网/transport/release.json','本机运行资料':'Library/Application Support/Orca 网页助手/本机资料/a.json','共用防重回执':'Library/Application Support/Orca 网页答复/答复回执/a.txt','登录绑定':'Library/Application Support/Orca 网页助手登录/client.json',
 'Orca 内部资料':'Library/Application Support/orca/state/a.json','助手记忆':'.orca/bots/甲/memory/a.md','助手职责文件':'.orca/bots/甲/SOUL.md','隐藏目录':'.claude/projects/a.md','SSH':'.ssh/a.txt','应用目录':'Applications/a/b.txt'};
const yes={'客户交付':'Documents/客户 甲/成品/画册.pdf','普通目录':'Documents/项目/报告.pdf','配置单文件名':'Documents/客户 甲/配置单.pdf','桌面子目录':'Desktop/交稿/图.png'};
const out={};
for(const [k,p]of Object.entries(no)){const f=put(home+'/'+p),x=l.inspect(f,'delivery','c');assert(x.reason,'应拒绝 '+k);out['拒绝 '+k]=x.reason}
for(const [k,p]of Object.entries(yes)){const x=l.inspect(put(home+'/'+p),'delivery','c');assert(!x.reason,'应允许 '+k+' '+x.reason);out['允许 '+k]=true}
const other=home+'/Library/Application Support/orca/chat-scratch/'+'0'.repeat(32)+'/a.html';put(other);assert.equal(l.inspect(other,'delivery','c').reason,'other');out['拒绝 其他会话预览目录']='other';
fs.rmSync(home,{recursive:true});console.log(JSON.stringify({complete:true,通过:Object.keys(out).length,out},null,1));
