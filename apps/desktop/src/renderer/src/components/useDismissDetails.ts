import {useEffect,useRef} from "react";
export function useDismissDetails(){
  const ref=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    const outside=(e:PointerEvent)=>{const el=ref.current;if(el?.open && !el.contains(e.target as Node))el.open=false;};
    const escape=(e:KeyboardEvent)=>{const el=ref.current;if(el?.open && !el.querySelector("details[open]") && e.key==="Escape"){e.stopImmediatePropagation();el.open=false;el.querySelector("summary")?.focus();}};
    document.addEventListener("pointerdown",outside,true);document.addEventListener("keydown",escape,true);
    return ()=>{document.removeEventListener("pointerdown",outside,true);document.removeEventListener("keydown",escape,true);};
  },[]);
  return ref;
}
