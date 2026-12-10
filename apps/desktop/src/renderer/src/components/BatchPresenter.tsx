import {useEffect,useRef,useState} from "react";
import {defaultLayout,type CutPlan} from "@roughcut/core/pure";
import {bg,applyPresenterPlacement,type Block} from "../background";
import {t} from "../interface-language";
import {PresenterCanvas} from "./PresenterCanvas";

export function BatchPresenter({block,source,time,backgroundTime,video,ids}:{block:Block;source:string;time:number;backgroundTime:number;video:NonNullable<CutPlan["input"]["video"]>;ids:string[]}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [circle,setCircle]=useState(()=>block.circle??defaultLayout().circle);
  useEffect(()=>{dialog.current?.showModal();},[]);
  const [sizeOnly,setSizeOnly]=useState(false);
  const close=()=>bg.setState({placing:false});
  return <dialog ref={dialog} className="modal batch-presenter" aria-label={t("批量编排主轨画面")} onCancel={close}>
    <h3>{t("批量编排主轨画面")} · {ids.length}</h3>
    <p>{t("拖动画面调整位置，拖动右下角调整大小")}</p>
    <PresenterCanvas width={video.width} height={video.height} source={source} time={time}
      background={block} backgroundTime={backgroundTime} circle={circle} onChange={next=>{setCircle(next);setSizeOnly(false);}}/>
    <label className="batch-size">{t("主轨画面大小")}
      <input type="range" min="10" max="100" step="1" value={Math.round(circle.size*100)}
        onChange={e=>{setCircle({...circle,size:e.currentTarget.valueAsNumber/100});setSizeOnly(true);}}/>
      <output>{Math.round(circle.size*100)}%</output>
    </label>
    <label><input type="checkbox" checked={!sizeOnly} onChange={e=>setSizeOnly(!e.currentTarget.checked)}/> {t("同时统一位置")}</label>
    <div className="modal-actions"><button className="btn" onClick={close}>{t("取消")}</button>
      <button className="btn primary" onClick={()=>{applyPresenterPlacement(ids,sizeOnly?{size:circle.size}:{x:circle.x,y:circle.y,size:circle.size});close();}}>{t("应用到所选片段")} ({ids.length})</button></div>
  </dialog>;
}
