# Tests sync with two simulated devices (ports 8831, 8832) and a stand-in cloud, running the real js/sync.js.
# Run: python synctest/server.py   then open http://127.0.0.1:8830/harness, and in the browser's console:
#   await suite([...T1, ...T2])      (about 90 seconds; every line should say ok). Localhost only; no account is touched.
import http.server, json, threading, time, sys, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); DB = {}; L = threading.Lock(); CLOCK = [int(time.time()*1000)]
HOOK = b"<script>addEventListener('message',async e=>{if(!e.data||!e.data.js)return;let r,x;try{r=await (0,eval)('(async()=>{'+e.data.js+'})()')}catch(q){x=String(q&&q.stack||q)}e.source.postMessage({id:e.data.id,r,x},'*')});addEventListener('error',e=>(window.__err=window.__err||[]).push(e.message));addEventListener('unhandledrejection',e=>(window.__err=window.__err||[]).push('rej '+(e.reason&&e.reason.stack||e.reason)));if(!localStorage.getItem('ib.tour')){localStorage.setItem('ib.tour','done');localStorage.setItem('ib.syncOn','1')}let __on=true;Object.defineProperty(navigator,'onLine',{get:()=>__on});addEventListener('load',async()=>{window.S=await import('/js/store.js');window.V=await import('/js/viewer.js')});window.setOn=v=>{__on=v;if(v)dispatchEvent(new Event('online'))}</script>"
FB = {
'app': "export const initializeApp=()=>({});",
'auth': "export const getAuth=()=>({currentUser:null});export const onAuthStateChanged=(a,f)=>setTimeout(()=>f({uid:'u1',email:'sim'}),0);export const signOut=async()=>{};export class GoogleAuthProvider{}",
'firestore': """
const J=(u,b)=>fetch(u,b?{method:'POST',body:JSON.stringify(b)}:{}).then(r=>r.json());
export const getFirestore=()=>({}),collection=()=>({}),doc=(d,...p)=>({id:p.at(-1)}),where=(f,o,v)=>({since:v.ms}),orderBy=()=>({}),query=(c,...w)=>({since:w.find(x=>'since'in x).since}),serverTimestamp=()=>'ST';
export const Timestamp={fromMillis:ms=>({ms})};
const wrap=x=>x&&({...x,st:{toMillis:()=>x.st}});
export function onSnapshot(q,cb){let seen={},first=true,stop=false;(async function go(){while(!stop){if(navigator.onLine){const all=await J('/db?since='+q.since).catch(()=>null);if(all){const ch=Object.entries(all).filter(([id,x])=>seen[id]!==x.st).sort((a,b)=>a[1].st-b[1].st);if(ch.length||first){first=false;let mx=window.__got||0;for(const[id,x]of ch){seen[id]=x.st;mx=Math.max(mx,x.st)}window.__busy=(window.__busy||0)+1;Promise.resolve(cb({docChanges:()=>ch.map(([id,x])=>({type:'added',doc:{id,data:()=>wrap(x),metadata:{hasPendingWrites:false}}}))})).finally(()=>{window.__busy--;window.__got=mx})}}}await new Promise(r=>setTimeout(r,150))}})();return()=>{stop=true}}
export async function runTransaction(db,fn){for(let n=0;n<6;n++){let g=null,w=null;if(!navigator.onLine)throw Error('offline');await fn({get:async r=>{const x=await J('/doc?'+r.id);g={id:r.id,st:x?x.st:0};return{exists:()=>!!x,data:()=>wrap(x)}},set:(r,d)=>{w={id:r.id,d}}});if(!w)return;const ok=await J('/set',{...w,expect:g.st});if(ok.ok)return}throw Error('contention')}
"""}
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a,directory=ROOT,**k)
    def log_message(s,*a): pass
    def out(s,b,t='application/json'):
        s.send_response(200); s.send_header('Content-Type',t); s.send_header('Cache-Control','no-store'); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b)
    def do_GET(s):
        p,_,q=s.path.partition('?')
        if p=='/sw.js': return s.send_error(404)
        if p=='/db':
            n=int(float(q.split('=')[1]));
            with L: return s.out(json.dumps({k:v for k,v in DB.items() if v['st']>=n}).encode())
        if p=='/doc':
            with L: return s.out(json.dumps(DB.get(q)).encode())
        if p=='/max':
            with L: b=str(max([v['st'] for v in DB.values()] or [0])).encode()
            s.send_response(200); s.send_header('Access-Control-Allow-Origin','*'); s.send_header('Content-Length',str(len(b))); s.end_headers(); return s.wfile.write(b)
        if p=='/wipe':
            with L: DB.clear(); return s.out(b'1')
        if p.startswith('/fakefb/'): return s.out(FB[p.split('firebase-')[1].split('.')[0]].encode(),'text/javascript')
        if p=='/harness': return s.out(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'harness.html'),'rb').read(),'text/html')
        if p=='/js/sync.js':
            b=open(ROOT+'/js/sync.js','rb').read(); a=b"https://www.gstatic.com/firebasejs/13.5.0/"; assert a in b
            return s.out(b.replace(a,b'/fakefb/').replace(b'ms = 2000',b'ms = 100').replace(b'retry || 2000',b'retry || 100').replace(b', 20000)',b', 800)'),'text/javascript')
        if p in('/','/index.html'):
            b=open(ROOT+'/index.html','rb').read(); i=b.index(b'<head>')+6; return s.out(b[:i]+HOOK+b[i:],'text/html; charset=utf-8')
        return super().do_GET()
    def do_POST(s):
        x=json.loads(s.rfile.read(int(s.headers['Content-Length'])))
        with L:
            cur=DB.get(x['id']); ok=(cur['st'] if cur else 0)==x['expect']
            if ok: CLOCK[0]+=1; DB[x['id']]={**x['d'],'st':CLOCK[0]}
        s.out(json.dumps({'ok':ok}).encode())
http.server.ThreadingHTTPServer.request_queue_size = 256
for p in (8831,8832): threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1',p),H).serve_forever,daemon=True).start()
http.server.ThreadingHTTPServer(('127.0.0.1',8830),H).serve_forever()
