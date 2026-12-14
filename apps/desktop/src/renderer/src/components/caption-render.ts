import {clipDuration} from "@roughcut/core/pure";
import {project} from "../project";
import {projectCues,displayCues} from "../project-captions";
import {clipStart} from "../presenter-storage";
import {timelineCues,type CutPlan,type CaptionImage} from "@roughcut/core/pure";

// Page breaks affect display only. The enclosing ASR interval remains the
// timing authority; proportional sub-pages are not word timestamps.
export function pagesFor(text: string, width: number, font: string) {
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.font = font;
  const lines: string[] = [];
  let line = "";
  for (const token of text.trim().split(/(\s+|[\p{Script=Han}\p{Punctuation}])/u).filter(Boolean)) {
    if (line && ctx.measureText(line + token).width > width) {
      lines.push(line.trim());
      line = "";
    }
    for (const ch of token) {
      if (line && ctx.measureText(line + ch).width > width) {
        lines.push(line.trim());
        line = "";
      }
      if (line || ch.trim()) line += ch;
    }
  }
  if (line.trim()) lines.push(line.trim());
  const pages = [];
  for (let i = 0; i < lines.length; i += 2) pages.push(lines.slice(i, i + 2).join("\n"));
  return pages;
}

// Rasterize with Chromium so the installed preview font (including FontFace),
// line wrapping and accepted corrections are also available to the encoder.
export function captureCaptions(plan: CutPlan,clipId=project.getState().selected): CaptionImage[] {
  const {clips,captionChanges}=project.getState();
  const clip = clips.find(c=>c.id===clipId);
  const windowStart = clip ? clipStart(clips,clip.id) : 0;
  const windowEnd = clip ? windowStart + clipDuration(clip) : Infinity;
  const cues=clip?displayCues(projectCues(clips,captionChanges))
    .filter(cue=>cue.start<windowEnd && cue.end>windowStart):
    timelineCues(plan).map(c=>({...c,start:c.outputStart,end:c.outputEnd}));
  const box = document.querySelector<HTMLElement>(".subtitle-overlay");
  const video = plan.input.video;
  if (!box?.dataset.captionRender || !video || !cues.length) return [];
  const {style,family,weight} = JSON.parse(box.dataset.captionRender);
  const w=Math.min(box.clientWidth,box.clientHeight*video.width/video.height);
  const h=w*video.height/video.width;
  const size=Math.max(10,Math.min(34,w*.06,h*.065))*style.scale;
  if (!(w>0 && h>0)) throw new Error("字幕预览尚未就绪，请稍后导出");
  const font = weight+" "+size+"px "+family;
  const scale = video.width/w;
  const canvas = document.createElement("canvas");
  canvas.width = video.width;
  // A fixed transparent strip allows all frames to share one overlay stream.
  canvas.height = Math.min(video.height,Math.ceil((h*.07+size*3.1)*scale));
  const ctx=canvas.getContext("2d")!;
  ctx.scale(scale,scale);
  const output: CaptionImage[]=[];
  for (const row of cues) {
      const pages=pagesFor(row.text,w*.86,font);
      const length=pages.reduce((n,page)=>n+page.length,0);
      let offset=0;
      for (const page of pages) {
        const from=row.start+(row.end-row.start)*offset/length;
        offset+=page.length;
        const to=row.start+(row.end-row.start)*offset/length;
        const start=Math.max(from,windowStart)-windowStart,end=Math.min(to,windowEnd)-windowStart;
        if (end<=start) continue;
        ctx.clearRect(0,0,w,canvas.height/scale);
        ctx.font=font;ctx.textAlign="center";ctx.textBaseline="middle";
        const lines=page.split("\n"), lineHeight=size*1.35;
        const top=canvas.height/scale-h*.07-lines.length*lineHeight;
        if (style.plate) {
          const width=Math.max(...lines.map(line=>ctx.measureText(line).width))+size*.44;
          ctx.fillStyle="rgba(12,12,12,.72)";
          ctx.fillRect((w-width)/2,top,width,lines.length*lineHeight);
        }
        lines.forEach((line,i)=>{
          const y=top+(i+.5)*lineHeight;
          ctx.lineJoin="round";ctx.lineWidth=size*.1;ctx.strokeStyle="#181818";
          if(style.outline) ctx.strokeText(line,w/2,y);
          ctx.fillStyle=style.color;ctx.fillText(line,w/2,y);
        });
        output.push({start,end,png:canvas.toDataURL("image/png").split(",")[1]});
      }

  }
  return output;
}
