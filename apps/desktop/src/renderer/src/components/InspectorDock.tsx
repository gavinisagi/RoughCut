import {t,useInterfaceLanguage} from "../interface-language";
import {useLayoutEffect, useRef, useState, type ReactNode} from "react";
import {createPortal} from "react-dom";

declare global { interface Window { roughcutInspectorResults?:()=>HTMLElement|null } }

export function InspectorDock({children, onFloat}: {children:ReactNode; onFloat:(floating:boolean)=>void}) {
  const language = useInterfaceLanguage(s=>s.language);
  const dock = useRef<HTMLDivElement>(null);
  const popup = useRef<Window|null>(null);
  const [host] = useState(()=>document.createElement("div"));
  const [floating,setFloating] = useState(false);
  const origin = useRef<{x:number;y:number}|null>(null);

  useLayoutEffect(()=>{
    if (popup.current) {
      popup.current.document.documentElement.lang=language;
      popup.current.document.title=t("RoughCut · 检查器");
    }
  },[floating,language]);

  function attach() {
    dock.current?.appendChild(host);
    popup.current=null;
    setFloating(false);
    onFloat(false);
  }
  useLayoutEffect(()=>{
    window.roughcutInspectorResults=()=>host.querySelector("#task-results");
    host.className="inspector-slot";
    dock.current?.appendChild(host);
    return ()=>{delete window.roughcutInspectorResults;popup.current?.close();host.remove();};
  },[host]);

  function detach(x=window.screenX+100,y=window.screenY+80) {
    if(popup.current)return;
    const child=window.open("about:blank","roughcut-inspector",
      `width=760,height=650,left=${Math.round(x)},top=${Math.round(y)}`);
    if(!child)return;
    popup.current=child;
    child.document.title=t("RoughCut · 检查器");
    for(const node of document.querySelectorAll("style,link[rel=stylesheet]")) {
      const copy=node.cloneNode(true) as HTMLStyleElement|HTMLLinkElement;
      if(node instanceof HTMLLinkElement && copy instanceof HTMLLinkElement)copy.href=node.href;
      child.document.head.appendChild(copy);
    }
    child.document.body.className="floating-inspector";
    child.document.body.appendChild(host);
    child.addEventListener("pagehide",attach,{once:true});
    setFloating(true);
    onFloat(true);
  }
  return <div className="inspector-anchor" ref={dock}>{createPortal(<>
    <div className="inspector-grip" onPointerDown={e=>{
      if(floating||e.button!==0||e.target instanceof Element && e.target.closest("button"))return;
      origin.current={x:e.screenX,y:e.screenY};e.currentTarget.setPointerCapture(e.pointerId);
    }} onPointerMove={e=>{
      const start=origin.current;
      if(start && Math.hypot(e.screenX-start.x,e.screenY-start.y)>24){
        origin.current=null;detach(e.screenX-48,e.screenY-16);
      }
    }} onPointerCancel={()=>{origin.current=null}} onPointerUp={()=>{origin.current=null}}>
      <span>{t("检查器")}</span><button className="btn small" onClick={()=>floating?popup.current?.close():detach()}>{floating?t("停靠回右侧"):t("独立窗口 ↗")}</button>
    </div>{children}</>,host)}</div>;
}
