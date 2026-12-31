"""Low-load, serial suites. Only sets a temporary HOME and copies the signed service code."""
import os,sys,subprocess,time,tempfile,shutil,json,socket,re
from pathlib import Path
TESTS=Path(__file__).resolve().parent
PROJECT=TESTS.parent
NODE='/opt/homebrew/opt/node@22/bin/node'
def port():
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        return s.getsockname()[1]
def clone(src,home):
    dst=home/'Service'
    shutil.copytree(src,dst)
    file=dst/'release.json'
    cfg=json.loads(file.read_text())
    cfg['port']=port()
    assert cfg['port']>=49152
    file.write_text(json.dumps(cfg))
    return dst
def run(src,out,suites):
    results={}
    for role in ('menu','connector'):
        for name in suites:
            with tempfile.TemporaryDirectory(dir='/private/tmp',prefix='och143-')as d:
                home=Path(d)
                root=clone(src,home)
                step=role+'-'+name
                log=out/(step+'.log')
                with log.open('wb') as stream:
                    job=subprocess.run([NODE,'--no-global-search-paths','--require',TESTS/'init.cjs',TESTS/(name+'.cjs'),root,role],
                        env={'HOME':d,'TMPDIR':d,'PATH':'/usr/bin:/bin:/opt/homebrew/bin'},cwd=d,stdout=stream,stderr=subprocess.STDOUT,timeout=80)
                print(step,job.returncode,flush=True)
                results[step]={'exit':job.returncode}
                if not job.returncode:
                    try:
                        raw=json.loads(log.read_bytes())
                        results[step]['cases']=raw.get('通过',raw.get('checks',raw.get('count')))
                    except (ValueError,AttributeError):
                        count=re.search(r'checks passed: (\d+)',log.read_text())
                        if count:results[step]['cases']=int(count[1])
    (out/'backend.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
    if any(r['exit'] for r in results.values()):sys.exit(1)
if __name__=='__main__':
    os.umask(0o077)
    out=Path(sys.argv[2]);out.mkdir(parents=True)
    run(Path(sys.argv[1]).resolve(),out,sys.argv[3:]or ['多地核对','多地附件','model','edges','owner-cases','附件边界','文件交付验证','合并核对','ownership','isolation'])
