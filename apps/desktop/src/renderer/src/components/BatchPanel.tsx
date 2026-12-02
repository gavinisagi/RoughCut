import {useState} from "react";
import {batch,runBatch} from "../batch-edit";
import {useStore} from "../store";
import {RoughFields} from "./ParamsPanel";
export function BatchPanel({ids}:{ids:string[]}) {
  const [params,setParams]=useState(()=>useStore.getState().params);
  const running=batch(s=>s.running);
  const busy=useStore(s=>!!(s.loading||s.asrBusy));
  if(!ids.length)return <div className="empty-state">请选择主轨片段</div>;
  return <section className="batch-panel panel card">
    <h3>已选 {ids.length} 个片段</h3>
    <RoughFields params={params} setParam={(key,value)=>setParams(p=>({...p,[key]:value}))}/>
    <div className="batch-actions">{(["粗剪","精剪"] as const).map(action=>
      <button key={action} className="btn primary" disabled={running||busy}
        onClick={()=>void runBatch(ids,action,params)}>{action}（{ids.length} 段）</button>)}</div>
  </section>;
}
