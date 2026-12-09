import {stretch} from "../audio/stretch";
import {t} from "../interface-language";
import {useEffect,useState} from "react";
import {engine} from "../audio/PreviewEngine";
import {prepareSource,useStore} from "../store";
import {envelopes,prepareSeams,scheduleGain,type Part} from "../seams";
import {project} from "../project";

export function SeamAudition({parts,index,close}:{parts:Part[];index:number;close:()=>void}){
  const [smooth,setSmooth]=useState(true);
  const [status,setStatus]=useState(t("准备试听…"));
  useEffect(()=>{
    let live=true;
    const context=new AudioContext();
    const start=async()=>{
      await context.resume();
      await prepareSeams(project.getState());
      const center=parts[index].offset;
      const from=Math.max(0,center-1),to=Math.min(parts.at(-1)!.offset+(parts.at(-1)!.b-parts.at(-1)!.a)/parts.at(-1)!.rate,center+1);
      const offline=new OfflineAudioContext(2,Math.ceil((to-from)*context.sampleRate),context.sampleRate);
      const curves=envelopes(parts,smooth);
      await Promise.all(parts.map(async(p,i)=>{
        const start=Math.max(p.offset,from),end=Math.min(p.offset+(p.b-p.a)/p.rate,to);
        if(end<=start||!p.media.audio)return;
        const {buffer}=await prepareSource(p.media);
        const source=offline.createBufferSource(),gain=offline.createGain();
        const a=p.a+(start-p.offset)*p.rate,b=a+(end-start)*p.rate;
        source.buffer=p.rate===1?buffer:stretch(offline,buffer,a,b,p.rate);source.connect(gain);gain.connect(offline.destination);
        scheduleGain(gain.gain,curves[i],a,b,start-from,p.rate);
        source.start(start-from,p.rate===1?a:0,end-start);
      }));
      if(!live)return;
      const buffer=await offline.startRendering();
      if(!live)return;
      const source=context.createBufferSource(),volume=context.createGain();
      volume.gain.value=engine.volume;source.buffer=buffer;source.loop=true;
      source.connect(volume);volume.connect(context.destination);source.start();
      setStatus(t("循环试听中"));
    };
    void start().catch(e=>{if(live)setStatus(String(e));});
    const off=useStore.subscribe(s=>{if(s.playMode!=="idle")close();});
    return ()=>{live=false;off();void context.close();};
  },[parts,index,smooth,close]);
  return <div className="seam-listen" role="group" aria-label={t("接缝试听")}><span>{status}</span>
    <button className="btn small" aria-pressed={!smooth} onClick={()=>setSmooth(false)}>{t("原声")}</button>
    <button className="btn small" aria-pressed={smooth} onClick={()=>setSmooth(true)}>{t("平滑")}</button>
    <button className="btn small" onClick={close}>{t("结束试听")}</button></div>;
}
