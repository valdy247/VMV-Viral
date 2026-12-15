import base64,json,os,subprocess,sys,tempfile,time
from pathlib import Path
import runpod

def handler(job):
    data=job.get("input") or {}
    if not isinstance(data,dict) or set(data)-{"preset"} or data.get("preset","toilet")!="toilet":
        return {"error":"Only the fixed toilet benchmark is enabled"}
    start=time.perf_counter()
    with tempfile.TemporaryDirectory(prefix="vmv-3d-") as tmp:
        output=Path(tmp)/"video.mp4"
        try:
            p=subprocess.run([sys.executable,"-u",str(Path(__file__).with_name("toilet.py")),"--output",str(output)],capture_output=True,text=True,timeout=110)
            if p.returncode!=0:
                print(p.stdout[-3000:],p.stderr[-3000:],flush=True)
                return {"error":"GPU benchmark failed","detail":(p.stderr or p.stdout)[-600:]}
            print(p.stdout[-3000:],flush=True)
            metrics=json.loads(p.stdout.strip().splitlines()[-1])
            if not output.is_file() or not 10000<=output.stat().st_size<=3200000:
                return {"error":"Video output outside pilot size limit","metrics":metrics}
            metrics["workerSeconds"]=round(time.perf_counter()-start,3)
            metrics["targetUnder30Seconds"]=metrics["workerSeconds"]<30
            return {"metrics":metrics,"mime":"video/mp4","videoBase64":base64.b64encode(output.read_bytes()).decode("ascii")}
        except subprocess.TimeoutExpired:
            return {"error":"Pilot exceeded the 110 second execution limit"}
        except Exception as e:
            return {"error":"Pilot failed","detail":str(e)[:300]}

if __name__=="__main__":
    runpod.serverless.start({"handler":handler})
