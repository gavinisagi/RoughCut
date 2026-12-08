import {create} from "zustand";
import type {LlmConfig} from "@roughcut/core";

type Provider="codex"|"http";
type Status="pending"|"ok"|"failed"|"skipped";
type Result={status:Status;message:string};
export const modelHealth=create<Record<Provider,Result>>(()=>({
  codex:{status:"pending",message:"正在查找本机 Codex"},
  http:{status:"skipped",message:"未配置 API Key · 已跳过"},
}));
let generation=0;
const pending=new Map<Provider,Promise<Result>>();
export function detectModels(http:LlmConfig){
  const run=++generation;
  function probe(provider:Provider,config:LlmConfig|"codex"){
    const publish=(result:Result)=>{
      if(run===generation)modelHealth.setState({[provider]:result});
      return result;
    };
    if(config!=="codex"&&!config.apiKey.trim()){
      pending.delete(provider);
      publish({status:"skipped",message:"未配置 API Key · 已跳过"});
      return;
    }
    publish({status:"pending",message:provider==="codex"?"正在查找本机 Codex":"正在测试连接"});
    pending.set(provider,(async()=>{
      try{
        if(config==="codex"){
          if(!await window.roughcut.codexAvailable())return publish({status:"skipped",message:"未发现本机 Codex"});
          if(run!==generation)return {status:"skipped",message:"配置已更新"} as Result;
          publish({status:"pending",message:"正在测试 Codex"});
        }
        const result=await window.roughcut.testLlm(config);
        return result.ok?publish({status:"ok",message:"已连接"}):publish({status:"failed",message:result.message});
      }catch(error){return publish({status:"failed",message:error instanceof Error?error.message:"连接测试失败"});}
    })());
  }
  probe("codex","codex");
  probe("http",http);
}
export async function checkedModel(config:LlmConfig|"codex"){
  const provider=config==="codex"?"codex":"http";
  const result=await pending.get(provider)??modelHealth.getState()[provider];
  return {ok:result.status==="ok",message:result.message};
}
