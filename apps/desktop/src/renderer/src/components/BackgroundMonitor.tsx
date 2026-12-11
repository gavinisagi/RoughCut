import {backgroundParts,toSource} from "@roughcut/core/pure";
import {t} from "../interface-language";
import {useEffect,useMemo,useState} from "react";
import {clipEnd,defaultLayout,type CutPlan} from "@roughcut/core/pure";
import {bg,cancelBackground,commitBlock} from "../background";
import {project} from "../project";
import {perform} from "../project-actions";
import {BatchPresenter} from "./BatchPresenter";
import {PresenterCanvas} from "./PresenterCanvas";

export function BackgroundMonitor({plan,source,time,output,playing,mainRate}:{mainRate:number;plan:CutPlan;source?:string;time:number;output:number;playing:boolean}){
  const {pending,selected,draft,layer,group,placing}=bg(),{backgrounds}=project();
  const [drawn,setDrawn]=useState(false);
  useEffect(()=>{setDrawn(!!pending?.original);
    if(!pending)return;
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.preventDefault();perform(cancelBackground());}};
    window.addEventListener("keydown",escape);return ()=>window.removeEventListener("keydown",escape);
  },[pending?.block.id]);
  const all=useMemo(()=>backgrounds.filter(b=>!b.disabled),[backgrounds]),original=all.find(b=>b.id===selected&&output>=b.start&&output<clipEnd(b));
  const visual=all.map(b=>draft?.id===b.id?draft:b).find(b=>output>=b.start&&output<clipEnd(b));
  const block=pending?.block??visual;
  const upcoming=all.find(b=>b.start>output)?.path;
  useEffect(()=>{
    if(!upcoming)return;
    const element=/\.(png|jpe?g|webp)$/i.test(upcoming)?new Image():document.createElement("video");
    if(element instanceof HTMLVideoElement){element.muted=true;element.preload="auto";}
    element.src="rcmedia://media/"+encodeURIComponent(upcoming);
    return ()=>{element.removeAttribute("src");if(element instanceof HTMLVideoElement)element.load();};
  },[upcoming]);
  if(!block||(!plan.input.video&&source))return null;
  const circle=block.circle??defaultLayout().circle;
  const edit=!!source&&group.length<2&&!playing&&!pending&&!!original;
  let backgroundTime=block.from+toSource(backgroundParts(block),output-block.start+(block.offset??0));
  let movieRate=backgroundParts(block).find(p=>backgroundTime-block.from>=p.start&&backgroundTime-block.from<p.end)?.rate??1;
  for(const h of [...block.holds].sort((a,b)=>a.at-b.at)){if(backgroundTime<=h.at)break;if(backgroundTime<h.at+h.extra){backgroundTime=h.at;movieRate=0;break;}backgroundTime-=h.extra;}
  return <div className="bg-monitor"><PresenterCanvas width={plan.input.video?.width??1280} height={plan.input.video?.height??720} source={source} time={time}
    mainRate={mainRate} movieRate={movieRate} cropDrawn={drawn} playing={playing} background={pending?undefined:block} backgroundTime={Math.min(block.to,backgroundTime)} circle={circle}
    onChange={pending?c=>{setDrawn(true);bg.setState({pending:{...pending,block:{...block,circle:c}}});}:edit&&layer==="circle"?c=>bg.setState({draft:{...block,circle:c}}):undefined}
    onFrameChange={edit&&layer==="background"?f=>bg.setState({draft:{...block,framing:f}}):undefined}
    onFinish={()=>{const v=bg.getState().draft;if(v&&original)commitBlock(original,v);}}/>
    {source&&plan.input.video&&placing&&original&&group.length>1&&<BatchPresenter block={original} video={plan.input.video} source={source}
      time={time} backgroundTime={Math.min(block.to,backgroundTime)} ids={group}/>}
    {pending?<div className="bg-monitor-tools"><strong>{t("圈选人像")}</strong><span>{t(pending.original?"拖动选区移动取景，拖动边缘缩放，或在空白处重新圈选":"从脸部中心向外拖动")}</span>
      <button onClick={()=>perform(cancelBackground())}>{t("取消")}</button><button disabled={!drawn} onClick={()=>commitBlock(pending.original??null,pending.block)}>{t("确认人像")}</button></div>:
    null}
  </div>;
}
