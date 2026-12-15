import {addManualCut,selectionStats} from "@roughcut/core/pure";
import type {Filler} from "./filler-cuts";
import type {Project} from "./project";
import {anchorNotes,emptyChanges,sourceCues,type EditorCue} from "./project-captions";
import {rippleBackgroundVideo} from "./recording-links";

export function autoSpokenCuts(before:Project,eligible:Filler[]){
  const clips=[...before.clips],accepted:Filler[]=[];
  const changes=before.captionChanges??emptyChanges;
  const cues=sourceCues(before.clips,changes);
  const replacements=new Map<EditorCue,string>();
  for(const cut of [...eligible].sort((a,b)=>b.a-a.a)){
    const index=clips.findIndex(c=>c.id===cut.clip),clip=clips[index],plan=clip?.plan;
    if(!plan||cut.listenOnly||cut.b>(accepted.at(-1)?.a??Infinity)||selectionStats(plan,cut.start,cut.end).reason)continue;
    if(plan.cuts.some(v=>!v.enabled&&v.pause[0]<cut.end&&v.pause[1]>cut.start))continue;
    const matching=cues.filter(c=>c.start<cut.b&&c.end>cut.a);
    // Never cut against a stale or independently rewritten subtitle.
    const cue=matching.find(c=>c.text===cut.sentence);
    if(!cue||matching.length!==1||cue.needsReview)continue;
    if(cue.noteKey&&cues.some(other=>other!==cue&&other.noteKey===cue.noteKey))continue;
    // Process from the end so earlier word offsets stay valid even for repeated text.
    const text=replacements.get(cue)??cue.text;
    if(cut.gap)replacements.set(cue,text);
    else{
      const at=cut.textOffset??text.indexOf(cut.phrase);
      if(at<0||text.slice(at,at+cut.phrase.length)!==cut.phrase||
        (cut.textOffset===undefined&&at!==text.lastIndexOf(cut.phrase)))continue;
      replacements.set(cue,text.slice(0,at)+text.slice(at+cut.phrase.length));
    }
    clips[index]={...clip,plan:addManualCut(plan,cut.start,cut.end),history:undefined};
    accepted.push(cut);
  }
  if(!accepted.length)return {next:before,count:0,accepted};
  const removed=[...changes.removed],replaceNotes=new Set<string>();
  const ripple=(t:number)=>t-accepted.reduce((sum,c)=>sum+Math.max(0,Math.min(t,c.b)-c.a),0);
  const notes=[];
  for(const [cue,text] of replacements){
    if(cue.noteKey)replaceNotes.add(cue.noteKey);
    else if(cue.source)removed.push(cue.source);
    const start=ripple(cue.start),end=ripple(cue.end);
    if(text.trim()&&end>start)notes.push({key:crypto.randomUUID(),start,end,text});
  }
  const priorNotes=anchorNotes(before.clips,changes.notes.filter(n=>!replaceNotes.has(n.key)));
  const captionChanges={...changes,removed,notes:[...priorNotes,...anchorNotes(clips,notes)]};
  const track=rippleBackgroundVideo(before,clips);
  return {next:{...before,clips,...track,captionChanges},count:accepted.length,accepted};
}
