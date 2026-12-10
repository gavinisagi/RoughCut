import {useRef} from "react";
import {defaultLayout} from "@roughcut/core/pure";
import {bg,commitBlock,locate,type Block} from "../background";
import {t} from "../interface-language";
import {perform} from "../project-actions";
import {useStore} from "../store";
import {clipEnd} from "@roughcut/core/pure";

const positions=[
  ["左上","上方居中","右上"],
  ["左侧居中","画面中心","右侧居中"],
  ["左下","下方居中","右下"],
];
export function PresenterPosition({block,cursor}:{block:Block;cursor:number}){
  const panel=useRef<HTMLDivElement>(null);
  const circle=block.circle??defaultLayout().circle;
  return <>
    <button aria-haspopup="dialog" onClick={e=>{
      useStore.getState().stopPlayback();
      bg.setState({layer:"circle",draft:null});
      if(cursor<block.start||cursor>=clipEnd(block))perform(locate(block.start));
      const rect=e.currentTarget.getBoundingClientRect(),el=panel.current!;
      el.style.left=Math.max(4,Math.min(innerWidth-252,rect.left))+"px";
      el.style.top=Math.max(4,rect.top-164)+"px";
      el.showPopover();
    }}>{t("头像位置")}</button>
    <div ref={panel} popover="auto" role="dialog" aria-label={t("头像位置")} className="presenter-position">
      <strong>{t("头像位置")}</strong>
      <div className="position-grid">{positions.flatMap((row,y)=>row.map((label,x)=>{
        const left=x/2,top=y/2,selected=circle.x===left&&circle.y===top;
        return <button key={label} aria-pressed={selected} onClick={()=>{
          if(!selected)commitBlock(block,{...block,circle:{...circle,x:left,y:top}});
          panel.current?.hidePopover();
        }}>{t(label)}</button>;
      }))}</div>
      <small>{t("也可在预览中拖动头像微调")}</small>
    </div>
  </>;
}
