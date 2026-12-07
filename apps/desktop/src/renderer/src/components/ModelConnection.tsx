import {modelHealth} from "../model-health";
import {useStore} from "../store";

export function ModelConfigButton(){
  return <button className="btn small model-config" onClick={()=>useStore.getState().setSettingsOpen(true)}>⚙ 模型配置</button>;
}
export function ModelConnection(){
  const health=modelHealth(),settings=useStore(s=>s.settings);
  const preferred=settings.reviewProvider;
  const connected=health[preferred].status==="ok"?preferred:health.codex.status==="ok"?"codex":health.http.status==="ok"?"http":null;
  const waiting=health.codex.status==="pending"||health.http.status==="pending";
  const color=connected?"ok":waiting?"pending":"failed";
  const name=connected==="codex"?"Codex":settings.llmModel;
  return <div className="model-connection" data-health={color} role="status"><i aria-hidden="true"/>{connected?name+" 已连接":waiting?(health.codex.status==="pending"?health.codex.message:"正在测试 "+settings.llmModel):"暂无可用模型"}</div>;
}
