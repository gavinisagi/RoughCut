import {groupCaptionText,type CaptionInput} from "@roughcut/core";
import {transcribeTimeline} from "./timeline-asr";
import {fillerAudio} from "./filler-audio";
import {sourceData,sourceKey,sourceAudio,sourceAdvice,releaseAnalysis} from "./source-analysis";
import type {SessionPayload,ThumbsPayload} from "./session";
import {trackOverview} from "./track-overview";
import {renderProject,type RenderClip} from "./project-render";
import { editStages } from "./stages";
import {readFile,writeFile,rename,rm} from "node:fs/promises";
import { randomUUID } from "node:crypto";
import semanticPolicy from "../../../../docs/policies/semantic-edit-v1.md?raw";
import type { CutPlan, TranscribeOptions } from "@roughcut/core";
import { existsSync, createReadStream, statSync, writeFileSync, renameSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import {
  BrowserWindow, Menu, type MenuItemConstructorOptions,
  app,
  clipboard, dialog,
  ipcMain,
  protocol,
  shell,
} from "electron";
import {
  roughStagePreview, roughStageChild, stageAnalysis, recomputeInstance, analyzeAudio, uncutPlan, type AnalysisParams,
  timedWhisperRows,
  prioritizeExport,stopMediaProcesses,probeMedia, videoFrameTimes, type PresenterLayout,
  assertPlan,
  buildReport,
  exportCut,
  isAudioOnlyPath,
  proofread, proofreadAndReview, codexExecutable, createSpokenReviewer, analyzeChapters, type ChapterInput,
  codexReview,llmReview,semanticAnchors,
  reviewTestSamples,
  testReviewSettings,
  normalizePlan,
  transcribeAudio,
  whisperAvailable,
  type LlmConfig,
  type SpeechSegment,
} from "@roughcut/core";
import { lastImportFolder, rememberImport } from "./import-folder.js";
import { MediaSession, fromMediaUrl, toMediaUrl } from "./session.js";

const subtitleFiles = new Map([
  ["notosanssc", "NotoSansSC[wght].ttf"],
  ["notoserifsc", "NotoSerifSC[wght].ttf"],
  ["mashanzheng", "MaShanZheng-Regular.ttf"],
]);
let session = new MediaSession();
const prepared=new Map<string,{key:string;owner:MediaSession;payload:Promise<SessionPayload>;proxy?:string;thumbs?:ThumbsPayload}>();


import {english} from "../shared/english";
let interfaceEnglish = false;
ipcMain.on("interface:language", (_event, language:unknown) => { interfaceEnglish = language === "en"; });
const dialogLabel = (label:string) => interfaceEnglish ? english[label] ?? label : label;

const smokeIndex = process.argv.indexOf("--smoke");
const SMOKE = smokeIndex >= 0;
const smokeVideo = SMOKE ? process.argv[smokeIndex + 1] : undefined;
/** With --smoke-play, start compact preview and capture a burst of frames. */
const SMOKE_PLAY = process.argv.includes("--smoke-play");
/** With --smoke-review, transcribe + review before the screenshot. */
const SMOKE_REVIEW = process.argv.includes("--smoke-review");
const SMOKE_OUT = resolve(process.cwd(), "smoke.png");

protocol.registerSchemesAsPrivileged([
  {
    scheme: "rcmedia",
    privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, bypassCSP: true },
  },
]);

function createWindow(): BrowserWindow {
  const icon = join(import.meta.dirname, "../renderer/scissors.png");
  if (existsSync(icon) && !process.env.ROUGHCUT_HIDDEN_TEST) app.dock?.setIcon(icon);
  const win = new BrowserWindow({
    show: !process.env.ROUGHCUT_HIDDEN_TEST,
    width: 1480,
    height: 940,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: "#131313",
    title: "RoughCut",
    icon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.mjs"),
      contextIsolation: true,
      sandbox: false,
    },
  });

  win.webContents.setWindowOpenHandler(({url,frameName}) =>
    url === "about:blank" && frameName === "roughcut-inspector"
      ? {action:"allow", overrideBrowserWindowOptions:{minWidth:360,minHeight:360,
          show:!process.env.ROUGHCUT_HIDDEN_TEST, backgroundColor:"#191c23",autoHideMenuBar:true}}
      : {action:"deny"});
  win.webContents.on("did-create-window",child=>{
    child.webContents.on("will-navigate",e=>e.preventDefault());
    child.webContents.setWindowOpenHandler(()=>({action:"deny"}));
  });
  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void win.loadFile(join(import.meta.dirname, "../renderer/index.html"));
  }
  return win;
}

/** Capture N frames during playback to prove the preview actually moves. */
async function captureSeries(win: BrowserWindow, count: number, gapMs: number): Promise<void> {
  for (let i = 1; i <= count; i++) {
    const out = resolve(process.cwd(), `smoke-play-${String(i).padStart(2, "0")}.png`);
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const image = await win.webContents.capturePage();
        if (image.isEmpty()) throw new Error("empty capture");
        writeFileSync(out, image.toPNG());
        console.log(`frame ${i}/${count} -> ${out}`);
        break;
      } catch (err) {
        console.error(`frame ${i} attempt ${attempt} failed:`, err);
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    await new Promise((r) => setTimeout(r, gapMs));
  }
  app.exit(0);
}

async function captureSmoke(win: BrowserWindow): Promise<void> {
  // capturePage can transiently fail (compositor "UnknownVizError"); retry.
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      win.focus();
      const image = await win.webContents.capturePage();
      if (image.isEmpty()) throw new Error("empty capture");
      writeFileSync(SMOKE_OUT, image.toPNG());
      console.log(`smoke screenshot -> ${SMOKE_OUT}`);
      app.exit(0);
      return;
    } catch (err) {
      console.error(`smoke capture attempt ${attempt} failed:`, err);
      await new Promise((r) => setTimeout(r, 900));
    }
  }
  app.exit(1);
}

void app.whenReady().then(async () => {
  const MIME: Record<string, string> = {
    ".png":"image/png", ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".webp":"image/webp",
    ".mp4": "video/mp4",
    ".m4v": "video/mp4",
    ".mov": "video/quicktime",
    ".mkv": "video/x-matroska",
    ".webm": "video/webm",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".mp3": "audio/mpeg",
    ".flac": "audio/flac",
  };

  // Serve local media with proper HTTP Range support. Chromium's media stack
  // seeks by issuing Range requests; without a 206 response it assumes the
  // source is unseekable and every seek snaps back to 0 — which shows up as
  // "the preview freezes on the first frame".
  protocol.handle("rcmedia", (request) => {
    try {
      const filePath = fromMediaUrl(request.url);
      const stat = statSync(filePath);
      const mime = MIME[extname(filePath).toLowerCase()] ?? "application/octet-stream";
      const range = request.headers.get("Range");
      const m = range ? /bytes=(\d+)-(\d*)/.exec(range) : null;
      if (m) {
        const start = Number(m[1]);
        const end = m[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1;
        if (start >= stat.size || end < start) {
          return new Response(null, {
            status: 416,
            headers: { "Content-Range": `bytes */${stat.size}` },
          });
        }
        const stream = Readable.toWeb(
          createReadStream(filePath, { start, end }),
        ) as ReadableStream;
        return new Response(stream, {
          status: 206,
          headers: {
            "Content-Type": mime,
            "Accept-Ranges": "bytes",
            "Content-Range": `bytes ${start}-${end}/${stat.size}`,
            "Content-Length": String(end - start + 1),
          },
        });
      }
      const stream = Readable.toWeb(createReadStream(filePath)) as ReadableStream;
      return new Response(stream, {
        status: 200,
        headers: {
          "Content-Type": mime,
          "Accept-Ranges": "bytes",
          "Content-Length": String(stat.size),
        },
      });
    } catch (err) {
      console.error(`[rcmedia] failed for ${request.url}:`, err);
      return new Response(`Bad media request: ${String(err)}`, { status: 400 });
    }
  });

  ipcMain.handle("subtitle:font", async (_event, id: string) => {
    const filename = subtitleFiles.get(id);
    if (!filename) throw new Error("未知字幕字体");
    const { readFile } = await import("node:fs/promises");
    return Uint8Array.from(await readFile(join(app.getPath("appData"), "RoughCut", "fonts", id, filename))).buffer;
  });
  const win = createWindow();
  const historyItem=(redo:boolean):MenuItemConstructorOptions=>({
    label:redo?"Redo":"Undo",accelerator:redo?"CmdOrCtrl+Shift+Z":"CmdOrCtrl+Z",
    click:async (_item,focused)=>{
      const contents=(focused instanceof BrowserWindow?focused:win).webContents;
      const editable=await contents.executeJavaScript("!!document.activeElement?.closest('input,textarea,[contenteditable=true]')");
      if(editable || contents!==win.webContents){if(redo)contents.redo();else contents.undo();}
      else contents.send("timeline:history",redo);
    }
  });
  const menu:MenuItemConstructorOptions[]=[
    {role:"fileMenu"},{label:"Edit",submenu:[historyItem(false),historyItem(true),{type:"separator"},
      {role:"cut"},{role:"copy"},{role:"paste"},{role:"pasteAndMatchStyle"},{role:"delete"},{role:"selectAll"}]},
    {role:"viewMenu"},{role:"windowMenu"}
  ];
  if(process.platform==="darwin")menu.unshift({role:"appMenu"});
  Menu.setApplicationMenu(Menu.buildFromTemplate(menu));

  // Only JSON files previously chosen in a native dialog can be reopened by path.
  const indexFile=join(app.getPath("userData"),"recent-projects.json");
  type Recent={path:string;time:number};
  let recent:Recent[]=[];
  try{const rows=JSON.parse(await readFile(indexFile,"utf8"));if(Array.isArray(rows))
    recent=rows.filter(r=>typeof r?.path==="string"&&Number.isFinite(r.time));}catch{/* First launch. */}
  const allowed=new Set(recent.map(r=>r.path));
  function storeRecent(rows:Recent[]){
    const tmp=indexFile+".new";
    writeFileSync(tmp,JSON.stringify(rows),"utf8");
    renameSync(tmp,indexFile);
    recent=rows;
    return recent;
  }
  ipcMain.handle("project:list",()=>recent);
  ipcMain.handle("project:forget",(_,path:string)=>storeRecent(recent.filter(r=>r.path!==path)));
  ipcMain.handle("project:remember",(_,path:string,previous?:string)=>{
    if(!allowed.has(path))throw Error("Unknown project path");
    return storeRecent([{path,time:Date.now()},...recent.filter(r=>r.path!==path&&r.path!==previous)]);
  });
  ipcMain.handle("project:open",async (_,path?:string)=>{
    if(!path){
      const chosen=await dialog.showOpenDialog(win,{properties:["openFile"],filters:[{name:"RoughCut",extensions:["json"]}]});
      if(chosen.canceled)return null;
      path=chosen.filePaths[0];
      allowed.add(path);
    }
    if(!allowed.has(path)||extname(path).toLowerCase()!==".json")throw Error("Invalid project path");
    return {path,text:await readFile(path,"utf8")};
  });
  ipcMain.handle("project:unsaved",async ()=> (await dialog.showMessageBox(win,{type:"question",
    message:dialogLabel("保存当前项目的修改？"),buttons:["保存","放弃修改","取消"].map(dialogLabel),cancelId:2,defaultId:0})).response);


  ipcMain.handle("layout:release", (_e, url: string) => session.releasePreview(fromMediaUrl(url)));
  ipcMain.handle("layout:frames", (_e, path: string) => videoFrameTimes(path));
  ipcMain.handle("layout:asset", async () => {
    const result = await dialog.showOpenDialog(win, { properties: ["openFile"], filters: [
      { name: dialogLabel("图片或视频"), extensions: ["png","jpg","jpeg","webp","mp4","mov","webm","m4v"] }
    ] });
    if (result.canceled) return null;
    return probeMedia(result.filePaths[0]);
  });
  ipcMain.handle("layout:preview", async (_e, planJson: unknown, presenter: PresenterLayout,seamCurves?:[number,number][][]) => {
    const output = session.previewPath();
    try {
      await exportCut(normalizePlan(assertPlan(planJson)), { output, presenter,seamCurves, preset: "ultrafast" });
      return toMediaUrl(output);
    } catch (error) {
      session.releasePreview(output);
      throw error;
    }
  });

  ipcMain.handle("project:prepareClip", async (_event, path:string, size:number, params:AnalysisParams) => {
    const media = await sourceData(path).media;
    if (media.sizeBytes !== size) throw Error("素材文件已变化");
    const saved=editStages(join(app.getPath("userData"),"edit-stages"),path).plan;
    if(saved?.confirmedStage) return saved;
    return uncutPlan(media,params);
  });
  ipcMain.handle("project:advice",async (_event,path:string,range?:[number,number])=>{
    const item=prepared.get(path);
    if(!item||session!==item.owner||item.key!==sourceKey(path))throw Error("素材发生变化，请重新定位");
    const result=await sourceAdvice(path,range);
    if(prepared.get(path)!==item||item.key!==sourceKey(path))throw Error("素材发生变化，请重新定位");
    return result;
  });
  ipcMain.handle("project:recompute", async (_event, previous:CutPlan, params:AnalysisParams)=>{
    const plan=assertPlan(previous);
    const source=plan.confirmedStage?.originalMedia ?? plan.input;
    const media=await probeMedia(source.path);
    if(media.sizeBytes!==source.sizeBytes) throw Error("素材文件已变化");
    if(!media.audio) throw Error("片段没有音轨");
    const raw=await sourceAudio(media.path);
    const analysis=plan.confirmedStage ? stageAnalysis(raw,plan.input.durationSec,plan.confirmedStage.sourceKeep) : raw;
    return recomputeInstance(plan.input,analysis,params,plan);
  });
  ipcMain.handle("filler:audio",(_event,path,parts,recognize)=>fillerAudio(path,parts,recognize));
  ipcMain.handle("speech:anchors",(_event,rows:SpeechSegment[],config:LlmConfig|"codex")=>semanticAnchors(rows,config,codexExecutable()));
  ipcMain.handle("project:overview", (_e,path:string,level:"wave"|"coarse"|"detail")=>trackOverview(path,level));
  ipcMain.handle("project:probe", (_e,path:string)=>sourceData(path).media);
  ipcMain.handle("project:render", async (_e, clips:RenderClip[], output?:string,options?:Parameters<typeof renderProject>[3])=>{
    const dest=output ?? session.previewPath();
    try {await prioritizeExport(()=>renderProject(clips,dest,r=>{if(!win.isDestroyed())win.webContents.send("export:progress",r);},options));}
    catch(e){if(!output) session.releasePreview(dest);throw e;}
    return output ?? toMediaUrl(dest);
  });
  ipcMain.handle("dialog:selectVideo", async (_e,multiple=false) => {
    const userData = app.getPath("userData");
    const folder = await lastImportFolder(userData);
    const res = await dialog.showOpenDialog(win, {
      ...(folder ? { defaultPath: folder } : {}),
      title: dialogLabel("选择口播视频"),
      filters: [
        { name: dialogLabel("媒体文件"), extensions: ["mp4", "mov", "mkv", "m4v", "webm", "wav", "mp3", "m4a", "flac","jpg","jpeg","png","webp"] },
        { name: dialogLabel("所有文件"), extensions: ["*"] },
      ],
      properties: multiple ? ["openFile","multiSelections"] : ["openFile"],
    });
    const file = res.canceled ? undefined : res.filePaths[0];
    if (!file) return null;
    await rememberImport(userData, file);
    return multiple ? res.filePaths : file;
  });

  let subtitleDestination: string | undefined;
  ipcMain.handle("subtitles:write", async (_event, path:string, text:string) => {
    if (path !== subtitleDestination || extname(path).toLowerCase() !== ".srt" || !text.trim()) throw Error("请选择字幕保存位置");
    const temporary=join(dirname(path),randomUUID()+".tmp");
    try {
      await writeFile(temporary,text,{encoding:"utf8",flag:"wx"});
      await rename(temporary,path);
      subtitleDestination=undefined;
    } finally {await rm(temporary,{force:true});}
  });
  ipcMain.handle("dialog:selectSave", async (_e, defaultPath: string) => {
    const subtitles=extname(defaultPath).toLowerCase()===".srt";
    const res = await dialog.showSaveDialog(win, {
      title: subtitles ? dialogLabel("导出字幕") : isAudioOnlyPath(defaultPath) ? dialogLabel("导出音频") : dialogLabel("导出成片"),
      defaultPath,
      filters: subtitles ? [{name:dialogLabel("SubRip 字幕"),extensions:["srt"]}] : isAudioOnlyPath(defaultPath)
        ? [{ name: dialogLabel("音频文件"), extensions: ["wav", "flac", "m4a", "mp3"] }]
        : [{ name: dialogLabel("MP4 视频"), extensions: ["mp4"] }],
    });
    if(subtitles && !res.canceled)subtitleDestination=res.filePath;
    return res.canceled ? null : res.filePath;
  });

  const stageDirectory=join(app.getPath("userData"),"edit-stages");
  ipcMain.handle("plan:confirm",async (_e, plan:CutPlan,revision:number,clipId?:string,base?:CutPlan)=>{
    if ((plan.confirmedStage?.original ?? plan.input.path)!==session.currentPath) throw Error("当前素材已切换");
    const {count,duration}=roughStagePreview(plan);
    if (!count || !duration) throw Error("请至少保留一段可播放内容并选择要移除的静音");
    const original=plan.confirmedStage?.original??plan.input.path;
    const child = roughStageChild(plan, plan.confirmedStage?.originalMedia ?? plan.input);
    return editStages(stageDirectory,original,revision,base??plan,undefined,"粗剪前","pause",child,clipId);
  });
  ipcMain.handle("plan:stages", (_event, media: string, revision?: number, plan?: CutPlan, target?: number, name?: string, cutGroup?: "pause" | "segment", clipId?:string, inheritLegacy?:boolean) => {
    if (plan && (plan.confirmedStage?.original ?? plan.input.path) !== session.currentPath) throw new Error("素材已切换");
    return editStages(join(app.getPath("userData"), "edit-stages"),media,revision,plan,target,name,cutGroup,undefined,clipId,inheritLegacy);
  });
  let reviewSpoken = createSpokenReviewer();

  ipcMain.handle("project:retain",(_e,paths:string[])=>{
    const keep=new Set(paths);releaseAnalysis(keep);
    for(const [path,item] of prepared)if(!keep.has(path)){
      if(session===item.owner)session=new MediaSession();
      prepared.delete(path);void item.payload.finally(()=>item.owner.dispose()).catch(()=>{});
    }
  });
  ipcMain.handle("session:activate",(_e,path:string,needThumbs:boolean)=>{
    const item=prepared.get(path);
    if(!item||item.key!==sourceKey(path))return null;
    session=item.owner;reviewSpoken=createSpokenReviewer();
    return {proxy:item.proxy,thumbs:needThumbs?item.thumbs:undefined};
  });
  ipcMain.handle("session:open",async (_e,path:string,warm=false)=>{
    const key=sourceKey(path);
    let item=prepared.get(path);
    if(!item||item.key!==key){
      if(item)item.owner.dispose();
      const owner=new MediaSession();
      const active=()=>session===owner&&!win.isDestroyed();
      const payload=owner.open(path,url=>{
        if(item)item.proxy=url;
        if(active())win.webContents.send("session:proxy-ready",url,path);
      },ratio=>{if(active())win.webContents.send("session:proxy-progress",ratio,path);},thumbs=>{
        if(item)item.thumbs=thumbs;
        if(active())win.webContents.send("session:thumbs-ready",thumbs,path);
      });
      item={key,owner,payload};prepared.set(path,item);
      payload.catch(()=>{if(prepared.get(path)===item)prepared.delete(path);owner.dispose();});
    }
    if(!warm){reviewSpoken=createSpokenReviewer();session=item.owner;}
    const source=await item.payload;
    return item.proxy?{...source,videoUrl:item.proxy,proxyPending:false}:source;
  });

  ipcMain.handle("session:export", async (_e, planJson: unknown, opts: {
    speeds?:import("@roughcut/core/pure").SpeedRange[];
    seamCurves?: [number,number][][];
    captionImages?: import("@roughcut/core").CaptionImage[];
    output?: string;
    audioOutput?: string;
    crf?: number;
    preset?: string;
    presenter?: PresenterLayout;
    writeReport?: boolean;
  }) => {
    const plan = normalizePlan(assertPlan(planJson));
    const result = await prioritizeExport(()=>exportCut(plan, {
      speeds:opts.speeds,seamCurves:opts.seamCurves, captionImages: opts.captionImages,
      presenter: opts.presenter,
      output: opts.output,
      audioOutput: opts.audioOutput,
      crf: opts.crf,
      preset: opts.preset,
      onProgress: (ratio) => {
        if (!win.isDestroyed()) win.webContents.send("export:progress", ratio);
      },
    }));
    const report = buildReport(plan, result);
    let reportPath: string | null = null;
    if (opts.writeReport !== false) {
      const base = opts.output ?? opts.audioOutput;
      if (base) {
        reportPath = `${base}.report.json`;
        writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf8");
      }
    }
    return { ...result, reportPath };
  });

  ipcMain.handle("plan:save", async (_e, planJson: unknown, defaultPath: string) => {
    const res = await dialog.showSaveDialog(win, {
      title: dialogLabel("保存剪辑计划"),
      defaultPath,
      filters: [{ name: dialogLabel("RoughCut 计划"), extensions: ["json"] }],
    });
    if (res.canceled || !res.filePath) return null;
    const temporary=res.filePath+"."+randomUUID()+".tmp";
    try{
      await writeFile(temporary,JSON.stringify(planJson,null,2),"utf8");
      await rename(temporary,res.filePath);
    }finally{await rm(temporary,{force:true});}
    allowed.add(res.filePath);
    return res.filePath;
  });

  ipcMain.handle("shell:reveal", (_e, path: string) => {
    shell.showItemInFolder(path);
  });

  ipcMain.handle("asr:available", (_e, override?: string) => whisperAvailable(override));

  ipcMain.handle(
    "asr:transcribe",
    async (
      _e,
      opts: {
        duration: number;
        timeline?: (import("@roughcut/core").SpeedRange & {path:string;silent?:boolean})[];
        sourceKeep?: [number,number][];
        whisperCli?: string;
        whisperModel?: string;
        language?: string;
      },
    ) => {
      const path = session.currentPath;
      if (!path) throw new Error("没有打开的媒体");
      const sessionId=session;
      const options:TranscribeOptions = {
        phraseTiming: true, sourceKeep: opts.sourceKeep,
        binary: opts.whisperCli || undefined,
        model: opts.whisperModel || undefined,
        language: opts.language || "auto",
        onProgress: (ratio) => {
          if (!win.isDestroyed() && sessionId===session) win.webContents.send("asr:progress", ratio);
        },
      };
      const asr=opts.timeline?await transcribeTimeline(opts.timeline,options):await transcribeAudio(path,options);
      return { engine: asr.engine, segments: (asr.alignedRows ?? timedWhisperRows(asr.segments, opts.duration)).map(row => row.end > opts.duration ? { ...row, timingUnavailable: true } : row) };
    },
  );

  const grouping=new Map<string,AbortController>();
  win.webContents.on("destroyed",()=>{for(const request of grouping.values())request.abort();});
  ipcMain.on("captions:cancel",(event,id:string)=>{
    if(event.sender===win.webContents)grouping.get(id)?.abort();
  });
  ipcMain.handle("captions:group",async(event,id:string,input:CaptionInput,config:LlmConfig|"codex")=>{
    if(event.sender!==win.webContents||grouping.has(id))throw Error("Invalid grouping request");
    const request=new AbortController();
    grouping.set(id,request);
    try{
      return await groupCaptionText(input,config,request.signal,config==="codex"?codexExecutable():undefined);
    }finally{grouping.delete(id);}
  });
  const chapterRequests = new Map<string, AbortController>();
  win.webContents.on("destroyed", () => {
    for (const controller of chapterRequests.values()) controller.abort();
  });
  ipcMain.handle("chapters:analyze", async (event, id: string, input: ChapterInput) => {
    if (event.sender !== win.webContents || chapterRequests.has(id)) throw Error("章节分析请求无效");
    const controller = new AbortController();
    chapterRequests.set(id, controller);
    try {
      return await analyzeChapters(input, {executable: codexExecutable(), signal: controller.signal});
    } finally {
      chapterRequests.delete(id);
    }
  });
  ipcMain.on("chapters:cancel", (event, id: string) => {
    if (event.sender === win.webContents) chapterRequests.get(id)?.abort();
  });
  ipcMain.handle("chapters:copy", (event, text: string) => {
    if (event.sender === win.webContents && typeof text === "string") clipboard.writeText(text);
  });

  // LLM review runs in main: the renderer's CSP blocks external API calls.
  ipcMain.handle("asr:codex-available",()=>!!codexExecutable());
  const combined=new Map<string,AbortController>();
  win.webContents.on("destroyed",()=>{for(const task of combined.values())task.abort();});
  ipcMain.on("asr:cancel-combined",(event,id:string)=>{
    if(event.sender===win.webContents)combined.get(id)?.abort();
  });
  ipcMain.handle("asr:combined",async(event,id:string,plan:CutPlan,opts:TranscribeOptions)=>{
    const source=assertPlan(plan),path=session.currentPath;
    if(event.sender!==win.webContents||!path||path!==(source.confirmedStage?.original??source.input.path)||
        combined.has(id))throw Error("素材已切换");
    const controller=new AbortController();
    combined.set(id,controller);
    try{
      return await proofreadAndReview(path,source,opts,semanticPolicy,codexExecutable(),controller.signal);
    }finally{combined.delete(id);}
  });
  ipcMain.handle("asr:proofread", (_event, path:string, rows:SpeechSegment[]) => {
    if (session.currentPath !== path) throw new Error("素材已切换");
    return proofread(rows,codexExecutable());
  });
  function desktopCodex(segments: SpeechSegment[], instructions?: string, sparse = false) {
    return codexReview(segments, { executable:codexExecutable(), instructions, sparse });
  }
  ipcMain.handle(
    "asr:llm-review",
    async (event, segments: SpeechSegment[], config: LlmConfig | "codex", plan: CutPlan, opts: TranscribeOptions, requestId: string, batch=false) => {
      const source = assertPlan(plan);
      const path = batch ? (source.confirmedStage?.original ?? source.input.path) : session.currentPath;
      if (!path || path !== (plan.confirmedStage?.original ?? plan.input.path)) throw new Error("素材已切换");
      const current = () => !event.sender.isDestroyed();
      const report = (stage: string, done: number, total: number) => {
        if (!current()) throw new Error("素材或分析任务已切换");
        event.sender.send("asr:review-progress", requestId, stage, done, total);
      };
      return reviewSpoken(path,source,segments,config,opts,semanticPolicy,codexExecutable(),current,report);
    },
  );

  ipcMain.handle("asr:test-llm", async (_e, config: LlmConfig | "codex") => {
    if (config !== "codex") return testReviewSettings(config);
    try {
      const verdicts = await desktopCodex(reviewTestSamples);
      return { ok: true, model: "Codex", samples: reviewTestSamples.map(sample => ({
        ...verdicts.find(v => v.id === sample.id)!, text: sample.text,
      })) };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Codex 测试失败，请检查登录状态。" };
    }
  });

  ipcMain.handle("app:info", () => ({
    version: app.getVersion(),
    platform: process.platform,
  }));

  // --- smoke mode -----------------------------------------------------------
  if (SMOKE) {
    win.webContents.on("console-message", (details) => {
      console.log(`[renderer:${details.level}] ${details.message}`);
    });
    const timeout = setTimeout(() => void captureSmoke(win), SMOKE_REVIEW ? 240_000 : 25_000);
    ipcMain.handleOnce("smoke:done", async () => {
      clearTimeout(timeout);
      if (SMOKE_PLAY) {
        win.webContents.send("smoke:play");
        // Let playback spin up, then capture a burst across several seconds.
        setTimeout(() => void captureSeries(win, 8, 650), 900);
      } else {
        // Give the canvas one more frame to paint.
        setTimeout(() => void captureSmoke(win), 600);
      }
    });
    win.webContents.once("did-finish-load", () => {
      if (smokeVideo && !smokeVideo.startsWith("--")) {
        win.webContents.send("smoke:open", resolve(smokeVideo), SMOKE_REVIEW);
      } else {
        setTimeout(() => void captureSmoke(win), 2500);
      }
    });
  }
});

app.on("before-quit",stopMediaProcesses);
process.once("exit",stopMediaProcesses);
app.on("window-all-closed", () => {
  for(const item of prepared.values())item.owner.dispose();
  prepared.clear();session.dispose();
  app.quit();
});
