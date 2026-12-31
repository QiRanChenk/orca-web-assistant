"""Hard reload on the original authenticated synthetic tab. No input sent."""
from loop import put_config
import json,sys
async def check(p,home,tag,tests,shot,wire,ok,records,errs,offsite,out,row,wait,click):
 assert '--office-reply'in sys.argv and (home/'labCard').exists()
 L,ev=p.locator,p.evaluate
 async def reload():
  await p.reload()
  await p.wait_for_function("()=>!!window.cardMarkup&&typeof cardForm==='function'&&!!cardForm()&&!activeFetch&&!modal&&record?.number===901",timeout=8000)
  await p.wait_for_timeout(300)
 async def save():
  await wait("cacheWrites.size===0&&!!sessionStorage.getItem(answerCache+record.key)")
 a=L('#decision input[name=case-q0]').nth(1)
 b=L('#decision input[name=case-q1]').first
 t=L('#decision [data-slot="2"]')
 n=L('#case-opinion')
 send=L('#decision .answer-submit')
 await row(901)
 await a.check();await b.check();await t.fill('重载后仍见扉页标题');await n.fill('保留合成整体意见')
 await save()
 ok('原始输入、题面和绑定值未写入浏览器记录',await ev("""()=>{const s=JSON.stringify(sessionStorage)+JSON.stringify(localStorage);return !s.includes(record.answerBinding)&&!s.includes('重载后仍见扉页标题')&&!s.includes('保留合成整体意见')&&!s.includes('导览册')}"""))
 await shot('01-整页重载前')
 await reload()
 ok('同标签整页重载后逐题、选项与整体补充全部恢复',await a.is_checked()and await b.is_checked()and await t.input_value()=='重载后仍见扉页标题' and await n.input_value()=='保留合成整体意见' and await send.is_enabled())
 await shot('02-整页重载后')
 await n.fill('');await t.fill('   ');await save();await reload()
 ok('清空后重载不恢复过期文字，按钮仍禁用',await send.is_disabled() and not (await t.input_value()).strip() and not await n.input_value() and await b.is_checked())
 await t.fill('会话更名时不能恢复');await save()
 put_config(home,'{"labRename":true}')
 await reload()
 ok('目标变化拒绝恢复并移除旧草稿，无预勾选',not await t.input_value() and not await a.is_checked() and await send.is_disabled() and await ev("!sessionStorage.getItem(answerCache+record.key)"))
 await t.fill('撤权后清除');await save()
 put_config(home,'{"revoked":true}')
 await ev("()=>api('snapshot',{resume:true}).catch(()=>{})")
 await wait('!session')
 ok('撤权清除草稿与缓存',await ev("()=>!decisions.size&&!Object.keys(sessionStorage).some(k=>k.startsWith(answerCache))"))
 ok('全过程零预检、零投递、无外部请求和脚本错误',not set(wire)&{'prepare','deliverReply','send','replay','redo'}and not await records() and not offsite and not errs)
 result=dict(tests=tests,viewport=p.viewport_size,entry=sys.argv[4],writes=wire.count('deliverReply'),received=len(await records()),offsite=offsite,errors=errs)
 (out/(tag+'.json')).write_text(json.dumps(result,ensure_ascii=False,indent=2))
 print(tag,len(tests),'passed','reload x3 no submission',flush=True)
