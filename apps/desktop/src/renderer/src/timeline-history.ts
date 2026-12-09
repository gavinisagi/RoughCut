import {create} from "zustand";
type Edit = {apply:(redo:boolean)=>Promise<void>|void; valid:(redo:boolean)=>boolean};
export const timelineHistory=create<{undo:Edit[];redo:Edit[]}>(()=>({undo:[],redo:[]}));
export function clearTimelineHistory(){
  timelineHistory.setState({undo:[],redo:[]});
}
export function recordEdit(edit:Edit){
  timelineHistory.setState(s=>({undo:[...s.undo,edit],redo:[]}));
}
let restoring=false;
export async function restoreEdit(redo:boolean){
  if(restoring)return;
  const state=timelineHistory.getState();
  const from=redo?state.redo:state.undo,edit=from.at(-1);
  if(!edit)return;
  if(!edit.valid(redo)){clearTimelineHistory();return;}
  restoring=true;
  try{
    await edit.apply(redo);
    timelineHistory.setState(redo?{redo:from.slice(0,-1),undo:[...state.undo,edit]}:
      {undo:from.slice(0,-1),redo:[...state.redo,edit]});
  }finally{restoring=false;}
}
