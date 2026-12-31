"""Mac LaunchAgent. One local socket in an exclusive 0700 directory, no TCP listeners."""
import os,sys,asyncio,pathlib,signal,tempfile,contextlib,stat,fcntl
from pathlib import Path
os.umask(0o077)
ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT))
from connector import Connector,client_tls
HOME=Path.home();BASE=HOME/'Library/Application Support/__OWA_STORAGE_EXTERNAL__'
DEV=asyncio.subprocess.DEVNULL
def private(p):
 s=p.lstat()
 if p.resolve()!=p or s.st_uid!=os.getuid()or not stat.S_ISDIR(s.st_mode)or s.st_mode&0o077:raise PermissionError
def status(value):
 with os.fdopen(os.open(BASE/'process.state',os.O_TRUNC|os.O_NOFOLLOW|os.O_CREAT|os.O_WRONLY,0o600),'w')as f:f.write(value)
async def supervise():
 bundle=HOME/'Applications/Orca 网页助手.app'
 if ROOT!=bundle/'Contents/Resources/Service' or not os.getuid():raise PermissionError
 import subprocess
 subprocess.run(['/usr/bin/codesign','--verify','--strict','--deep',str(bundle)],check=True,timeout=10,stdout=DEV,stderr=DEV)
 for p in [BASE,BASE/'state',ROOT,BASE/'transport']:private(p)
 lock=os.open(BASE/'instance.lock',os.O_RDWR|os.O_NOFOLLOW|os.O_CREAT,0o600)
 fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 ctl=asyncio.current_task()
 for sig in [signal.SIGTERM,signal.SIGINT,signal.SIGHUP]:asyncio.get_running_loop().add_signal_handler(sig,ctl.cancel)
 with tempfile.TemporaryDirectory(dir='/private/tmp',prefix='och126-')as d:
  p=Path(d)/'web.sock';private(Path(d))
  env={'HOME':str(HOME),'USER':HOME.name,'PATH':'/usr/bin:/bin:/usr/sbin:/sbin','LANG':'zh_CN.UTF-8'}
  status('starting')
  proc=await asyncio.create_subprocess_exec('/opt/homebrew/opt/node@22/bin/node','--no-global-search-paths',str(ROOT/'start.cjs'),str(p),stdin=DEV,stdout=DEV,stderr=DEV,env=env,cwd=ROOT)
  tasks=[asyncio.create_task(proc.wait())]
  try:
   async with asyncio.timeout(19):
    while not p.exists():
     if proc.returncode is not None:raise ChildProcessError
     await asyncio.sleep(.08)
   st=p.lstat()
   if not stat.S_ISSOCK(st.st_mode)or st.st_mode&0o077 or st.st_uid!=os.getuid():raise PermissionError
   conn=Connector(str(p),client_tls())
   tasks.append(asyncio.create_task(conn.run()))
   signal_ready=asyncio.create_task(conn.started.wait())
   try:
    await asyncio.wait(tasks+[signal_ready],timeout=12,return_when=asyncio.FIRST_COMPLETED)
    if signal_ready.done():
     status('online')
     await asyncio.wait(tasks,return_when=asyncio.FIRST_COMPLETED)
    if tasks[1].done():await tasks[1]
    if tasks[0].done():raise ChildProcessError
    raise TimeoutError
   finally:signal_ready.cancel()
  finally:
   if proc.returncode is None:
    with contextlib.suppress(ProcessLookupError):proc.terminate()
    try:await asyncio.wait_for(proc.wait(),3)
    except TimeoutError:proc.kill();await proc.wait()
   for t in tasks:t.cancel()
   await asyncio.gather(*tasks,return_exceptions=True)
if __name__=='__main__':
 try:asyncio.run(supervise())
 except BaseException as e:
  while getattr(e,'exceptions',()):e=e.exceptions[0]
  with contextlib.suppress(Exception):status('offline '+type(e).__name__+' '+str(getattr(e,'errno',0)))
 sys.exit(1)
