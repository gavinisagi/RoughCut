import {prepareOverview} from "./components/TrackStrip";
import {batch} from "./batch-edit";
import {project,readProject,type Clip} from "./project";
import {useStore,flushCutParams,prepareSource,cancelSourceSwitch} from "./store";
import {windowLayout} from "./background-track";
import {migrateBackgrounds} from "./background";
import {clipStart,sourceKeeps} from "./presenter-storage";
import {splitInstance} from "@roughcut/core/pure";
import {clipEnvelopes} from "./seams";
import {captureCaptions} from "./components/caption-render";

export async function addAssets(paths?:string[]) {
  const sources=paths??await window.roughcut.selectAssets()??[];
  const failures=[];
  for(const path of sources) {
    const existing=project.getState().assets.find(a=>a.media.path===path);
    if(existing && !existing.hidden && !existing.missing) continue;
    try {
      const media=await window.roughcut.probeAsset(path);
      if(existing && existing.media.sizeBytes!==media.sizeBytes) throw Error("素材文件已变化");
      const still=/\.(png|jpe?g|webp)$/i.test(path);
      if(!still)prepareOverview(media);
      project.setState(p=>({assets:p.assets.some(a=>a.media.path===path)
        ? p.assets.map(a=>a.media.path===path?{...a,hidden:false,missing:false}:a)
        : [...p.assets,{id:crypto.randomUUID(),media}]}));
      if(!still)await prepareSource(media);
    } catch {failures.push(path);}
  }
  void window.roughcut.retainSources(project.getState().assets.map(a=>a.media.path));
  if(failures.length) throw Error("无法读取素材："+failures.join("、"));
}
export function removeLibraryAssets(ids:string[]) {
  const remove=new Set(ids);
  project.setState(p=>{
    const referenced=new Set(p.clips.map(c=>c.asset));
    return {assets:p.assets.filter(a=>!remove.has(a.id)||referenced.has(a.id))
      .map(a=>remove.has(a.id)?{...a,hidden:true}:a)};
  });
  void window.roughcut.retainSources(project.getState().assets.map(a=>a.media.path));
}
export function clearEditor() {
  flushCutParams();
  cancelSourceSwitch();
  useStore.getState().stopPlayback();
  useStore.setState({plan:null,session:null,history:undefined,selection:null,presenterOpen:false,asrBusy:null,asrError:null});
}
export async function selectClip(id:string,preserveSelection=false) {
  const p=project.getState(),clip=p.clips.find(c=>c.id===id);
  if(!clip||useStore.getState().loading) return;
  const asset=p.assets.find(a=>a.id===clip.asset)!;
  flushCutParams();useStore.getState().stopPlayback();
  if(asset.missing)clearEditor();
  if(!preserveSelection)batch.setState({selection:null});
  project.setState({selected:id});
  if(!asset.missing) await useStore.getState().openPath(asset.media.path);
}
export async function insertClips(ids:string[],before?:string) {
  const editor=useStore.getState();
  if(editor.loading || !ids.length) return;
  const requested=new Set(ids);
  const assets=project.getState().assets.filter(a=>requested.has(a.id));
  if(assets.length!==requested.size) throw Error("素材库已变化，请重新选择素材");
  flushCutParams();
  if(assets.some(a=>/\.(png|jpe?g|webp)$/i.test(a.media.path)))throw Error("请将图片拖入背景轨");
  const added:Clip[]=[];
  useStore.setState({loading:"正在准备轨道片段…"});
  try {
    for(const asset of assets) {
      try {
        const plan=await window.roughcut.prepareClip(asset.media.path,asset.media.sizeBytes,editor.params);
        added.push({id:crypto.randomUUID(),asset:asset.id,plan});
      } catch(error) {
        project.setState(p=>({assets:p.assets.map(a=>a.id===asset.id?{...a,missing:true}:a)}));
        throw Error("请检查或重新定位素材 "+asset.media.path+"："+String(error));
      }
    }
    const p=project.getState();
    const index=before ? p.clips.findIndex(c=>c.id===before) : p.clips.length;
    if(index<0 || assets.some(a=>!p.assets.includes(a))) throw Error("项目已变化，请重新拖入素材");
    project.setState({clips:[...p.clips.slice(0,index),...added,...p.clips.slice(index)]});
  } finally {useStore.setState({loading:null});}
  await selectClip(added[0].id);
}
export async function splitClip(id:string,offset:number) {
  if(useStore.getState().loading)return;
  flushCutParams();
  const p=project.getState(),index=p.clips.findIndex(c=>c.id===id);
  const clip=p.clips[index];
  if(!clip?.plan)return;
  const [left,right]=splitInstance(clip.plan,offset);
  const next={...clip,id:crypto.randomUUID(),history:undefined,plan:right};
  const clips=[...p.clips];
  clips.splice(index,1,{...clip,plan:left},next);
  project.setState({clips});
  await selectClip(next.id);
  useStore.getState().seek(right.keepSegments[0][0]);
}
export function moveClip(id:string,before?:string) {
  if(id===before) return;
  const {clips}=project.getState(),clip=clips.find(c=>c.id===id);
  if(!clip)return;
  const rest=clips.filter(c=>c!==clip),index=rest.findIndex(c=>c.id===before);
  rest.splice(index<0?rest.length:index,0,clip);
  project.setState({clips:rest});
}
export async function removeClip(id:string) {
  const p=project.getState(),i=p.clips.findIndex(c=>c.id===id);
  const clips=p.clips.filter(c=>c.id!==id);
  project.setState({clips,assets:p.assets.filter(a=>!a.hidden||clips.some(c=>c.asset===a.id))});
  void window.roughcut.retainSources(project.getState().assets.map(a=>a.media.path));
  if(p.selected===id){clearEditor();project.setState({selected:null});if(clips.length) await selectClip(clips[Math.min(i,clips.length-1)].id);}
}
export async function restoreProject(file:File) {
  const data=JSON.parse(await file.text()),p=readProject(data);
  for(const a of p.assets) {
    try {const actual=await window.roughcut.probeAsset(a.media.path);a.missing=actual.sizeBytes!==a.media.sizeBytes;}
    catch {a.missing=true;}
    if(a.missing) a.hidden=false;
  }
  if(!data.format && !p.assets[0].missing) {
    clearEditor();project.setState({selected:null});
    const clip=p.clips[0],path=p.assets[0].media.path;
    const layout=localStorage.getItem("presenter-layout:"+path);
    if(layout){const saved=JSON.parse(layout);clip.layout={layout:saved.layout??saved,sourceCoordinates:saved.sourceCoordinates,keep:saved.keep??clip.plan!.keepSegments};}
  }
  if(data.backgrounds===undefined)p.backgrounds=migrateBackgrounds(p.clips);
  p.clips=p.clips.map(({layout,...clip})=>clip);
  clearEditor();batch.setState({selection:null,rows:[]});project.setState({...p,name:file.name.replace(/(?:\.roughcut)?\.json$/i,"")});
  await window.roughcut.retainSources(p.assets.map(a=>a.media.path));
  if(p.selected) await selectClip(p.selected);
  // Prepare the remaining online assets without delaying the restored editor.
  void (async()=>{
    for(const asset of p.assets){
      if(asset.missing||!project.getState().assets.some(a=>a.media===asset.media))continue;
      if(/\.(png|jpe?g|webp)$/i.test(asset.media.path))continue;
      prepareOverview(asset.media);
      try{await prepareSource(asset.media);}catch{/* Selection retries and surfaces the source error. */}
    }
  })();
}
export async function relink(id:string) {
  const path=await window.roughcut.selectVideo();if(!path)return;
  const media=await window.roughcut.probeAsset(path);
  const p=project.getState(),asset=p.assets.find(a=>a.id===id)!;
  if(media.sizeBytes!==asset.media.sizeBytes || Math.abs(media.durationSec-asset.media.durationSec)>.05) throw Error("文件与原素材不匹配");
  project.setState({assets:p.assets.map(a=>a===asset?{id,media}:a),clips:p.clips.map(c=>c.asset===id&&c.plan?{...c,plan:{...c.plan,input:{...media,durationSec:c.plan.input.durationSec},confirmedStage:c.plan.confirmedStage && {...c.plan.confirmedStage,original:path,originalMedia:media}}}:c)});
  if(p.clips.find(c=>c.id===p.selected)?.asset===id) await selectClip(p.selected!);
}
export async function saveProject() {
  flushCutParams();
  const p=project.getState();
  const {name,...data}=p;
  // Older desktop builds read per-clip layouts. Keep those snapshots at the file boundary.
  let start=0;
  const clips=p.clips.map(c=>{
    if(!c.plan)return c;
    const layout=windowLayout(p.backgrounds,start,c.plan.stats.outputDuration,true);
    start+=c.plan.stats.outputDuration;
    return layout.clips.length?{...c,layout:{layout,sourceCoordinates:true,keep:sourceKeeps(c.plan)}}:c;
  });
  const path=await window.roughcut.savePlan({format:"roughcut-project-v1",...data,clips},(name||"剪辑项目")+".roughcut.json");
  if(path)project.setState({name:path.split("/").pop()?.replace(/(?:\.roughcut)?\.json$/i,"")});
}
export async function renderTrack(preview:boolean) {
  flushCutParams();
  const p=project.getState();
  if(!p.clips.length) return;
  const output=preview?undefined:await window.roughcut.selectSavePath("轨道成片.mp4");
  if(output===null)return;
  if(p.assets.some(a=>a.media.path===output))throw Error("请选择与项目素材不同的输出文件");
  const clips=await Promise.all(p.clips.map(async c=>{
    if(!c.plan || p.assets.find(a=>a.id===c.asset)?.missing) throw Error("请先定位或打开轨道上的缺失素材");
    return {seamCurves:await clipEnvelopes(c.id,p),plan:c.plan,presenter:windowLayout(p.backgrounds,clipStart(p.clips,c.id),c.plan.stats.outputDuration),captionImages:captureCaptions(c.plan)};
  }));
  const state=useStore.getState();
  state.stopPlayback();
  useStore.setState({loading:"正在生成整轨"+(preview?"预览":"成片")+"…"});
  const off=window.roughcut.onExportProgress(r=>useStore.setState({loading:"正在生成整轨 · "+Math.round(r*100)+"%"}));
  try {return await window.roughcut.renderTrack(clips,output);}
  finally {off();useStore.setState({loading:null});}
}
export function perform(work:Promise<unknown>) {void work.catch(e=>useStore.setState({error:String(e)}));}
