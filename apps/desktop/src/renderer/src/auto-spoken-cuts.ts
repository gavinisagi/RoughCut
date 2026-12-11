import {addManualCut,selectionStats} from "@roughcut/core/pure";
import type {Filler} from "./filler-cuts";
import type {Project} from "./project";
import {anchorNotes,emptyChanges,projectCues,type EditorCue} from "./project-captions";
import {projectRecordings,rippleBackgroundVideo} from "./recording-links";

export function autoSpokenCuts(before:Project,eligible:Filler[],syncBackground=false){
  const clips=[...before.clips],accepted:Filler[]=[];
  const changes=before.captionChanges??emptyChanges;
  const cues=projectCues(before.clips,changes);
  const replacements=new Map<EditorCue,string>();
  for(const cut of [...eligible].sort((a,b)=>b.a-a.a)){
    const index=clips.findIndex(c=>c.id===cut.clip),clip=clips[index],plan=clip?.plan;
    if(!plan||cut.listenOnly||cut.b>(accepted.at(-1)?.a??Infinity)||selectionStats(plan,cut.start,cut.end).reason)continue;
    const matching=cues.filter(c=>c.start<cut.b&&c.end>cut.a&&c.text.includes(cut.phrase));
    if(matching.length>1)continue;
    const cue=matching[0];
    if(cue){
      const text=replacements.get(cue)??cue.text,at=text.indexOf(cut.phrase);
      if(at<0||at!==text.lastIndexOf(cut.phrase))continue;
      if(cue.noteKey&&cues.some(other=>other!==cue&&other.noteKey===cue.noteKey))continue;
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
  const captionChanges={removed,notes:[...priorNotes,...anchorNotes(clips,notes)]};
  const backgrounds=before.recordingLinks?.length?projectRecordings(before.backgrounds,before.recordingLinks,clips):before.backgrounds;
  const track=syncBackground?rippleBackgroundVideo(before,clips):{backgrounds};
  return {next:{...before,clips,...track,captionChanges},count:accepted.length,accepted};
}
