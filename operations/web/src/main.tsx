import {Handles,Images} from "./Research"
import {orbit} from "./orbit"
import {Passes} from "./Passes"
import {useState,useMemo,useEffect,useRef} from "react"
import {createRoot} from "react-dom/client"
import {ScanEye,Search,Volume2,VolumeX,Orbit,Focus,X,Activity,Radio,Globe2} from "lucide-react"
import {Globe,type Dot} from "./Globe"
import {key,when,places,palette,type Item,type Frame,type Pos} from "./types"
import "./style.css"

function now(){return Math.floor(Date.now()/1000)}
function useFeeds(mode:string,at?:number){
 const [frames,set]=useState<Record<string,Frame>>({})
 const [times,timeline]=useState<number[]>([])
 const [failure,fail]=useState(false)
 useEffect(()=>{
 const controller=new AbortController()
 const signal=controller.signal
 set({});fail(false)
 async function update(){
 try{
 const {sources,history}=await fetch("/api/index",{signal}).then(r=>r.json())
 timeline(history)
 fail(false)
 await Promise.all(sources.map(async (name:string)=>{
 try{
 const r=await fetch("/api/feed/"+name+"?mode="+mode+(at?"&at="+at:""),{signal})
 if(!r.ok)throw Error()
 const frame:Frame=await r.json()
 if(!signal.aborted)set(prev=>({...prev,[frame.source]:frame}))
 }catch{if(!signal.aborted)set(prev=>({...prev,[name]:{source:name,status:"OFF",records:[],error:"Request failed",fetched:0,ttl:0}}))}
 }))
 }catch{if(!signal.aborted)fail(true)}
 }
 void update()
 const timer=mode==="live"&&!at?setInterval(update,30000):undefined
 return ()=>{controller.abort();clearInterval(timer)}
 },[mode,at])
 return {frames,times,failure}
}
function App(){
 const [mode,changeMode]=useState("demo"),[at,rewind]=useState<number>()
 const {frames,times,failure}=useFeeds(mode,at)
 const [time,tick]=useState(now)
 const [tab,open]=useState(""),[query,search]=useState("")
 const [selected,select]=useState(""),[focus,fly]=useState<Pos>()
 const [hidden,hide]=useState<string[]>([])
 const [motion,effects]=useState(()=>localStorage.fx!=="off"&&!matchMedia("(prefers-reduced-motion: reduce)").matches)
 const [sound,audio]=useState(false)
 const input=useRef<HTMLInputElement>(null)
 const clock=at||time
 const rows=useMemo(()=>Object.values(frames).flatMap(f=>f.records).sort((a,b)=>b.rank-a.rank||b.observed-a.observed),[frames])
 const visible=useMemo(()=>rows.filter(r=>!hidden.includes(r.source)),[rows,hidden])
 const step=Math.floor(clock/15)*15
 const dots=useMemo(()=>visible.flatMap<Dot>(r=>{
 if(r.data.EPOCH){
  const p=orbit(r.data,r.source==="satellite.js"?r.observed:step)
  if(p)return [{...p,path:selected===key(r)||r.source==="satellite.js"?p.path:undefined,id:key(r),source:r.source,size:9}]
 }
 return r.lon!=null&&r.lat!=null?[{id:key(r),source:r.source,lat:r.lat,lon:r.lon,size:5+r.rank/15,path:r.data.trail as Pos[]|undefined,alt:(r.data.trail as Pos[]|undefined)?.at(-1)?.alt}]:[]
 }),[visible,selected,step])
 const active=rows.find(r=>key(r)===selected)
 function choose(id:string){
 select(id);open("");const d=dots.find(p=>p.id===id)
 if(d)fly({lon:d.lon,lat:d.lat,alt:Math.max(2100000,(d.alt||0)*2)})
 }
 useEffect(()=>{
 const timer=setInterval(()=>tick(now()),1000)
 function press(e:KeyboardEvent){
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();open("Search");search("")}
 if(e.key==="Escape"){open("");select("")}
 }
 window.addEventListener("keydown",press)
 return ()=>{clearInterval(timer);window.removeEventListener("keydown",press)}
 },[])
 useEffect(()=>{if(tab==="Search")input.current?.focus()},[tab])
 const contains=(s:string)=>s.toLowerCase().includes(query.trim().toLowerCase())
 const tools=["Sources","Briefing","Reverse image","Username"]
 const card=(r:Item)=><button key={key(r)} className={"event "+(key(r)===selected?"on":"")} onClick={()=>choose(key(r))}><span style={{color:palette[r.source]}}>{r.source} <small>{frames[r.source]?.status}</small></span><b>{r.title}</b><time>{when(r.observed)}</time></button>
 return <div className={motion?"app fx":"app"}>
 {motion&&<div className="boot"><ScanEye size={46}/> GOD’S EYE / INITIALIZING</div>}
 <header><div className="brand"><ScanEye size={31}/>GOD’S EYE</div>
 <button className="command" onClick={()=>{open("Search");search("")}}><Search size={15}/>Search <kbd>Ctrl K</kbd></button>
 <div className="push"></div><span className="clock">{when(time)}</span>
 <button onClick={()=>{effects(!motion);localStorage.fx=motion?"off":"on"}}>FX {motion?"ON":"OFF"}</button>
 <button aria-label={sound?"Mute":"Enable sound"} onClick={()=>audio(!sound)}>{sound?<Volume2/>:<VolumeX/>}</button>
 <button className="mode" onClick={()=>{changeMode(mode==="demo"?"live":"demo");rewind(undefined);select("");open("");hide([])}}>{mode==="demo"?"DEMO → Connect":"LIVE MODE → Demo"}</button></header>
 <main><aside><h2><Radio/>Data layers</h2>
 {Object.values(frames).map(f=><button key={f.source} className={"layer "+(hidden.includes(f.source)?"dim":"")} aria-pressed={!hidden.includes(f.source)} onClick={()=>hide(hidden.includes(f.source)?hidden.filter(s=>s!==f.source):[...hidden,f.source])}>
 <i style={{background:palette[f.source]}}/>{f.source}<span className="push"/><small>{f.status}</small>{f.records.length}</button>)}
 {failure&&<p role="alert">Service unavailable</p>}
 <h2><Activity/>Analysis</h2>{tools.map(t=><button key={t} className="tool" onClick={()=>open(t)}>{t}<span>↗</span></button>)}
 </aside>
 <section className="stage">
 <Globe dots={dots} selected={selected} motion={motion} clock={clock} focus={focus} onPick={choose}/>
 <div className="tag"><Globe2 size={16}/>{at?"REPLAY":mode==="demo"?"ARCHIVE / DEMO":"CONNECTED SOURCES"} · {dots.length} MAPPED</div>
 <button className="home" aria-label="Reset view" onClick={()=>fly({lat:21,lon:-110,alt:15200000})}><Focus/></button>
 <div className="radar"/>{active&&<div className="detail"><button className="close" onClick={()=>select("")}><X/></button>
 <label>{active.source} / {frames[active.source].status}</label><h3>{active.title}</h3>{active.detail}
 <p>Observed {when(active.observed)}<br/>Fetched {when(active.fetched)}</p>
 {active.lat!=null&&<p>{active.lat}, {active.lon}</p>}
 {!!active.data.EPOCH&&<Passes item={active} clock={clock}/>}<a href={active.url} target="_blank" rel="noreferrer">Open source ↗</a>
 </div>}</section>
 <aside className="stream"><h2><Orbit/>Event stream · {visible.length}</h2>{visible.map(card)}{!visible.length&&<p>No visible records. Check sources or enable a layer.</p>}</aside></main>
 <footer><b>{at?when(at):mode==="demo"?"DEMO SNAPSHOT":"LATEST"}</b>
 <input aria-label="Replay captured frames" type="range" min={0} max={times.length} value={at?times.indexOf(at):times.length} disabled={mode==="demo"||!times.length} onChange={e=>{rewind(times[+e.target.value]);select("")}}/>
 <button onClick={()=>rewind(undefined)}>Latest</button><span>{times.length} frames</span></footer>
 {tab&&<div className="veil" onClick={()=>open("")}><section className="modal" role="dialog" aria-label={tab} onClick={e=>e.stopPropagation()}><button className="close" onClick={()=>open("")}><X/></button><h2>{tab}</h2>
 {tab==="Search"&&<><input ref={input} placeholder="Place, event or record ID" value={query} onChange={e=>search(e.target.value)}/>
 {Object.entries(places).filter(([n])=>contains(n)).map(([n,p])=><button className="tool" key={n} onClick={()=>{fly({...p});open("");select("")}}>{n} ↗</button>)}
 {rows.filter(r=>contains([r.title,r.source,r.id,r.url,r.detail].join(" "))).slice(0,60).map(card)}</>}
 {tab==="Username"&&<Handles/>}{tab==="Reverse image"&&<Images/>}
 {tab==="Sources"&&Object.values(frames).map(f=><p key={f.source}><b>{f.source} / {f.status}</b> · {f.records.length} records · {f.ttl}s minimum interval<br/>{f.fetched?when(f.fetched):""} {f.error}</p>)}
 {tab==="Briefing"&&visible.slice(0,10).map(card)}
 </section></div>}
 </div>
}
createRoot(document.getElementById("root")!).render(<App/>)
