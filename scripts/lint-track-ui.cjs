// Run with Electron after building the desktop app. All media and settings are synthetic.
const {app, dialog, shell}=require("electron");
const fs=require("node:fs");
const path=require("node:path");
const {tmpdir}=require("node:os");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");
const dir=fs.mkdtempSync(path.join(tmpdir(),"roughcut-track-lint-"));
app.disableHardwareAcceleration();
if(process.platform==="darwin"&&process.env.ROUGHCUT_HIDDEN_TEST)app.setActivationPolicy("prohibited");
process.env.ROUGHCUT_CODEX=path.join(dir,"absent-codex");
const frames=process.env.ROUGHCUT_UI_EVIDENCE;
app.setPath("userData",path.join(dir,"profile"));
app.on("quit",()=>fs.rmSync(dir,{recursive:true,force:true}));
const sources=[path.join(dir,"A.mp4"),path.join(dir,"B.mp4")];
let subtitleDialogCount=0;
dialog.showSaveDialog=async(_,opts)=>{
  if(opts.defaultPath.endsWith(".srt")){
    subtitleDialogCount++;
    if(subtitleDialogCount===1)return {canceled:true};
    const folder=subtitleDialogCount===2?path.join(dir,"missing-folder"):dir;
    return {canceled:false,filePath:path.join(folder,"timeline.srt")};
  }
  return {canceled:false,filePath:path.join(dir,opts.defaultPath.endsWith(".json")?"project.json":"result.mp4")};
};
shell.showItemInFolder=()=>{};
dialog.showOpenDialog=async()=>({canceled:false,filePaths:sources});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function inspect(win){
  win.webContents.setBackgroundThrottling(false);
  win.setContentSize(1440,900);
  const {runFfmpeg}=await import("@roughcut/core");
  for(const [i,color] of ["red","blue"].entries()) {
    const sound=i?[]:["-f","lavfi","-i","aevalsrc=(0.45+0.35*sin(2*PI*t))*sin(2*PI*440*t):s=16000"];
    const marks="drawbox=x=3:y=65:w=8:h=60:color=white:t=fill,drawbox=x=12:y=105:w=65:h=8:color=white:t=fill";
    const filter=["-vf",(i?"":"drawbox=color=yellow:t=fill:enable='gte(t,5)',")+marks];
    await runFfmpeg(["-f","lavfi","-i","color="+color+":s=96x160:r=10",...sound,...filter,"-t",i?"5":"10","-c:v","libx264",sources[i]]);
  }
  const js=(code,gesture=false)=>win.webContents.executeJavaScript(code,gesture).catch(error=>{throw Error(code+" · "+error.message);});
  const wait=async code=>{
    for(let i=0;i<200;i++){if(await js(code))return;await sleep(50);}
    throw Error("界面未达到预期状态："+code);
  };
  const button=label=>js("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes("+JSON.stringify(label)+")).click()");
  const projectPath=path.join(dir,"project.json");
  const saveProject=async()=>{
    // Saving atomically replaces the file, even if the project data is unchanged.
    const previous=fs.statSync(projectPath,{throwIfNoEntry:false})?.ino;
    await button("保存项目");
    for(let i=0;i<200;i++){
      const current=fs.statSync(projectPath,{throwIfNoEntry:false});
      if(current&&current.ino!==previous)return JSON.parse(fs.readFileSync(projectPath));
      await sleep(50);
    }
    throw Error("Timed out waiting for project save");
  };
  const shot=async(name)=>{
    console.log("Rendering",name);
    await sleep(200);
    if (!process.env.ROUGHCUT_HIDDEN_TEST) win.show();
    const image=await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});
    assert.ok(!image.isEmpty());
    if(frames){fs.mkdirSync(frames,{recursive:true});fs.writeFileSync(path.join(frames,name+".png"),image.toPNG());}
    return image;
  };
  const drag=async(index)=>{
    await js(`{window.transfer=new DataTransfer(); document.querySelectorAll('.asset-card')[${index}].dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:transfer}));document.querySelector('.track-sheet').dispatchEvent(new DragEvent('dragover',{bubbles:true,dataTransfer:transfer}));}`);
    await wait("!!document.querySelector('.track-ghost')");
  };
  const drop=async(n)=>{
    await js("document.querySelector('.track-sheet').dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:transfer}));document.querySelector('.asset-card').dispatchEvent(new DragEvent('dragend',{bubbles:true}))");
    await wait("document.querySelectorAll('.track-item').length==="+n+" && !document.querySelector('.banner.loading')");
  };
  const rect=selector=>js("document.querySelector("+JSON.stringify(selector)+").getBoundingClientRect().toJSON()");
  await wait("document.querySelector('.track-clips')?.clientWidth>innerWidth*.85 && document.querySelector('.track-sheet').clientWidth>innerWidth*.85");
  await wait("document.querySelector('.logo img')?.naturalWidth>0");await shot("brand-empty");
  await button("添加素材");
  await wait("document.querySelectorAll('.asset-card').length===2");
  assert.ok(await js("!!document.querySelector('.track-hint') && !document.querySelector('.track-item')"));
  const card=i=>"document.querySelectorAll('.asset-card')["+i+"]";
  const context=i=>js(card(i)+".dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:120,clientY:120}))");
  await js(card(0)+".click()");await shot("library-selected");
  await js(card(1)+".dispatchEvent(new MouseEvent('click',{bubbles:true,metaKey:true}))");
  await context(0);await wait("document.querySelector('.asset-menu').innerText.includes('移除（2）')");
  await shot("library-menu");await js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
  await js(card(1)+".click()");await context(0);
  await wait("document.querySelector('.asset-menu').innerText.includes('移除（1）')");
  await button("从素材库移除");assert.ok(fs.existsSync(sources[0]));
  await button("添加素材");await wait("document.querySelectorAll('.asset-card').length===2");
  // Restore fixture order after removing and importing A.
  await context(0);await button("从素材库移除");await button("添加素材");
  await wait("document.querySelectorAll('.asset-card').length===2");
  await js(card(0)+".dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'F10',shiftKey:true}))");
  await wait("!!document.querySelector('.asset-menu')");
  await js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
  await js("document.querySelector('.file-menu summary').click()");await button("设置");
  await wait("!!document.querySelector('.settings-dialog')");await shot("settings");await button("取消");
  const labels=await js("Array.from(document.querySelectorAll('.track-ruler b'),b=>b.textContent)");
  assert.deepEqual(labels.slice(0,5),["00:00","00:05","00:10","00:15","00:20"]);
  await shot("empty");
  await drag(0);await drop(1);
  await button("导出成片");await wait("!!document.querySelector('.modal')");await shot("export");await button("仅字幕");
  assert.ok(await js("document.querySelector('.modal').innerText.includes('当前主轨道没有可导出的字幕')"));
  await button("取消");
  await js("document.querySelector('.monitor-options summary').click()");await button("画面编排");
  await wait("!!document.querySelector('.bg-monitor-tools')");await shot("presenter");await button("取消");
  await js("document.querySelector('[aria-label=静音]').click()");
  await wait("document.querySelector('[aria-label=预览音量]').value==='0'");
  await js("document.querySelector('[aria-label=静音]').click()");
  assert.equal(await js("document.querySelectorAll('.track-ruler').length"),1);
  assert.ok((await rect(".track-item")).width>(await rect(".track-clips")).width*.95);
  const clipMenu=i=>js("document.querySelectorAll('.track-item')["+i+"].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:40,clientY:120}))");
  await clipMenu(0);await button("实际比例");
  await button("＋ 背景");await wait("!!document.querySelector('.bg-monitor-tools')");await shot("arrange");await button("取消");
  await js("document.querySelector('.subtitle-menu summary').click()");
  await js("document.querySelector('.subtitle-menu input[type=checkbox]').click()");
  await wait("document.querySelector('.subtitle-menu').open");
  await shot("style-open");
  const outside=await rect(".track-ruler");
  for(const type of ["mouseDown","mouseUp"])win.webContents.sendInputEvent({type,button:"left",clickCount:1,x:Math.round(outside.x+30),y:Math.round(outside.y+8)});
  await wait("!document.querySelector('.subtitle-menu').open");
  await js("document.querySelector('.subtitle-menu summary').click();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
  await wait("!document.querySelector('.subtitle-menu').open && document.activeElement.matches('.subtitle-menu summary')");
  await drag(1);
  await wait("!!document.querySelector('.track-ghost canvas[data-ready]')");
  const a=await rect(".track-item"), ghost=await rect(".track-ghost");
  const tick=await rect(".track-ruler b:nth-child(2)"),origin=await rect(".track-ruler b");
  assert.ok(Math.abs(ghost.width-(tick.x-origin.x))<2 && Math.abs(a.width-2*ghost.width)<2);
  assert.ok(Math.abs(ghost.x-a.right)<2 && ghost.height>=48);
  const image=await shot("drag");
  // Check the rendered frame too: a styled but obscured/off-screen ghost fails.
  const scale=image.getSize().width/(await js("innerWidth"));
  const pixels=image.crop({x:Math.round((ghost.x+2)*scale),y:Math.round((ghost.y+32)*scale),
    width:Math.max(1,Math.floor((ghost.width-4)*scale)),height:Math.max(1,Math.floor(8*scale))}).toBitmap();
  let blue=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]>pixels[i+2]+45)blue++;
  assert.ok(blue>pixels.length/16,"拖入预览没有显示蓝色素材");
  await drop(2);
  const b=await rect(".track-item:nth-of-type(2)");
  assert.ok(Math.abs(b.width-ghost.width)<2 && Math.abs(b.x-ghost.x)<2);
  await wait("document.querySelectorAll('.track-item canvas[data-ready]').length===2");
  const strip=await js(`(()=>{
    const c=document.querySelector('.track-item canvas'),ctx=c.getContext('2d');
    const pixel=(fraction,y)=>Array.from(ctx.getImageData(Math.floor(c.width*fraction),Math.floor(c.height*y),1,1).data);
    const heights=[],rgba=ctx.getImageData(0,0,c.width,c.height).data;
    for(let x=0;x<c.width;x++){let n=0;for(let y=Math.ceil(c.height*.7);y<c.height;y++){if(rgba[(y*c.width+x)*4+1]>150)n++;}heights.push(n);}
    return [pixel(.2,.12),pixel(.8,.12),Math.min(...heights),Math.max(...heights)];
  })()`);
  assert.ok(strip[0][1]<80 && strip[1][1]>150,"片头红色与片尾黄色必须出现在各自的时间位置");
  assert.ok(strip[3]-strip[2]>2,"音频波形必须随音量改变");
  await shot("placed");
  const ruler=await rect(".track-ruler");
  const x=Math.round(a.x+a.width*.4);
  await js("document.querySelector('.track-clips').dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:"+x+",deltaY:-150}))");
  await wait("document.querySelector('.track-ruler').getAttribute('aria-label')!=='每格 5 秒'");
  const zoomed=await rect(".track-item");
  assert.ok(zoomed.width>a.width*2);
  const position=Math.round(zoomed.left+zoomed.width*.4);
  for(const type of ["mouseDown","mouseUp"])win.webContents.sendInputEvent({type,button:"left",clickCount:1,x:position,y:Math.round(ruler.y+10)});
  await wait("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='分割片段'&&!b.disabled)");
  await button("分割片段");
  await wait("document.querySelectorAll('.track-item').length===3 && !document.querySelector('.banner.loading')");
  const editMenu=require("electron").Menu.getApplicationMenu().items.find(item=>item.label==="Edit").submenu;
  const history=async redo=>{
    await wait("!document.querySelector('.delete-selection')");
    // Synthetic dialog clicks do not restore focus to the timeline on every desktop.
    await js("document.querySelector('.track-item:not(:disabled), .bg-block')?.focus()");
    await editMenu.items.find(item=>item.label===(redo?"Redo":"Undo")).click(undefined,win);
  };
  await history(false);await wait("document.querySelectorAll('.track-item').length===2");
  await history(true);await wait("document.querySelectorAll('.track-item').length===3");
  await js(`{const clips=document.querySelectorAll('.track-item'),d=new DataTransfer();
    clips[2].dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:d}));
    clips[1].dispatchEvent(new DragEvent('drop',{bubbles:true,clientX:clips[1].getBoundingClientRect().left+1,dataTransfer:d}));
    clips[2].dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:d}));}`);
  await wait("Array.from(document.querySelectorAll('.track-item strong'),e=>e.textContent).join(',')==='A.mp4,B.mp4,A.mp4'");
  await clipMenu(2);await button("适配轨道");
  win.setContentSize(1440,1024);await shot("split-insert");win.setContentSize(1440,900);
  const saved=await saveProject();
  const [left,middle,right]=saved.clips.map(c=>c.plan);
  assert.ok(Math.abs(left.sourceRange[1]-4)<.06);
  assert.equal(left.sourceRange[1],right.sourceRange[0]);
  assert.ok(Math.abs(left.stats.outputDuration+middle.stats.outputDuration+right.stats.outputDuration-15)<.01);
  await button("导出成片");await js("document.querySelector('.modal .path-row button').click()");await wait("document.querySelector('.modal .path-row input').value.endsWith('result.mp4')");
  await button("开始导出");await wait("!!document.querySelector('.export-done')");await js("document.querySelector('.modal-actions .primary').click()");
  const output=path.join(dir,"result.mp4");
  for(let i=0;i<300&&!fs.existsSync(output);i++)await sleep(50);
  const {ffmpegPath}=await import("@roughcut/core");
  for(const [second,channel] of [[1,0],[6,2],[13,0]]){
    const rgb=require("node:child_process").execFileSync(ffmpegPath(),["-v","error","-ss",String(second),"-i",output,"-vf","scale=1:1","-frames:v","1","-pix_fmt","rgb24","-f","rawvideo","-"]);
    assert.ok(rgb[channel]>200);
  }

  const background={id:"background",kind:"video",path:sources[0],start:0,from:0,to:10,holds:[],visibleDuration:10};
  // The background ends just after the source switch. Adding the departing
  // source time to the incoming clip start would briefly remove the compositor.
  const boundary=left.stats.outputDuration;
  const seamBackgrounds=[{...background,visibleDuration:boundary-.15},
    {...background,id:"following",start:boundary-.15,visibleDuration:1}];
  await require("./import-test-project.cjs")(js,dir,"seam.json",{...saved,selected:saved.clips[0].id,backgrounds:seamBackgrounds});
  await js("document.querySelector('.track-item').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1,clientX:document.querySelector('.track-item').getBoundingClientRect().right-10}))");
  await wait("!!document.querySelector('.bg-monitor canvas') && document.querySelector('.timecode').textContent.startsWith('00:03')");
  await js("window.seamCanvas=document.querySelector('.bg-monitor canvas');document.querySelector('.transport-buttons .accent').click()");
  await wait("document.querySelector('.timecode').textContent.startsWith('00:04.2')");
  assert.ok(await js("window.seamCanvas===document.querySelector('.bg-monitor canvas')"),"background compositor disappeared at source switch");
  await js("document.querySelector('.transport-buttons .accent').click();delete window.seamCanvas");
  await require("./import-test-project.cjs")(js,dir,"timeline.json",{...saved,backgrounds:[background]});
  await wait("!!document.querySelector('.bg-block')");
  const pointer=async(selector,fraction)=>{
    const r=await rect(selector);
    for(const type of ["mouseDown","mouseUp"])win.webContents.sendInputEvent({type,button:"left",clickCount:1,
      x:Math.round(r.x+r.width*fraction),y:Math.round(r.y+r.height*.5)});
  };
  await button("平滑接缝");
  await wait("document.querySelector('.bg-monitor video')?.readyState>=2 && !document.querySelector('.bg-monitor video').seeking");
  // Force a decode gap on the presenter and count paints on the visible canvas.
  const blankPaints=await js(`(async()=>{
    const video=document.querySelector('.bg-monitor video'),ctx=document.querySelector('.bg-monitor canvas').getContext('2d');
    const fill=ctx.fillRect;let paints=0;
    ctx.fillRect=function(...args){paints++;return fill.apply(this,args)};
    Object.defineProperty(video,'readyState',{configurable:true,value:1});
    try{
      video.dispatchEvent(new Event('seeked'));
      await new Promise(resolve=>setTimeout(resolve,100));
      return paints;
    }finally{delete video.readyState;ctx.fillRect=fill;video.dispatchEvent(new Event('seeked'))}
  })()`);
  assert.equal(blankPaints,0,"preview cleared while waiting for the presenter frame");
  await button("平滑接缝");
  await pointer(".bg-block",.3);await wait("!!document.querySelector('.bg-block[aria-pressed=true]') && !document.querySelector('.banner.loading')");const firstClip=await rect(".track-item"), rulerBox=await rect(".track-ruler");
  const inside=(firstClip.x+firstClip.width/2-rulerBox.x)/rulerBox.width;
  await pointer(".track-ruler",inside);
  await wait("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='贯穿裁切'&&!b.disabled)");
  await wait("!!document.querySelector('.bg-block[aria-pressed=true]')");
  await button("贯穿裁切");
  const throughSplit="document.querySelectorAll('.bg-block').length===2 && document.querySelectorAll('.track-item').length===4 && !document.querySelector('.banner.loading')";
  const restored="document.querySelectorAll('.bg-block').length===1 && document.querySelectorAll('.track-item').length===3 && !document.querySelector('.banner.loading')";
  await wait(throughSplit);
  await history(false);await wait(restored);
  await history(true);await wait(throughSplit);
  await history(false);await wait(restored);
  console.log("PASS split both tracks and atomic undo/redo");
  await pointer(".bg-block",.3);await pointer(".track-ruler",.4);
  await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'b',metaKey:true}))");
  await wait("document.querySelectorAll('.bg-block').length===2 && document.querySelectorAll('.track-item').length===3");
  await button("编辑主轨画面");
  await wait("!!document.querySelector('.bg-monitor-tools') && document.querySelectorAll('.bg-block').length===2");
  await shot("presenter-position");
  await button("取消");await wait("!!document.querySelector('.bg-block[aria-pressed=true]')");
  await button("编辑主轨画面");await wait("!!document.querySelector('.bg-monitor-tools')");
  const cropBox=await rect(".bg-monitor canvas");
  const cx=Math.round(cropBox.x+cropBox.width*.5),cy=Math.round(cropBox.y+cropBox.height*.5);
  win.webContents.sendInputEvent({type:"mouseDown",button:"left",clickCount:1,x:cx,y:cy});
  win.webContents.sendInputEvent({type:"mouseMove",buttons:["left"],x:cx+12,y:cy+8});
  win.webContents.sendInputEvent({type:"mouseUp",button:"left",clickCount:1,x:cx+12,y:cy+8});
  await button("确认人像");await wait("!document.querySelector('.bg-monitor-tools') && document.querySelectorAll('.bg-block').length===2");
  await history(false);await wait("!!document.querySelector('.bg-block[aria-pressed=true]')");
  await shot("background-split");
  const deleteKey=selector=>js(`document.querySelector(${JSON.stringify(selector)}).dispatchEvent(new KeyboardEvent('keydown',{key:'Backspace',bubbles:true}))`);
  await deleteKey(".bg-block[aria-pressed=true]");
  await wait("!!document.querySelector('dialog[open]')");
  await js("document.querySelector('dialog .btn').click()");
  await wait("!document.querySelector('.delete-selection')");
  assert.equal(await js("document.querySelectorAll('.bg-block').length"),2);
  await deleteKey(".bg-block[aria-pressed=true]");await button("确认删除");
  await wait("document.querySelectorAll('.bg-block').length===1");
  await history(false);await wait("document.querySelectorAll('.bg-block').length===2");

  const secondStart=await js("parseFloat(document.querySelectorAll('.bg-block')[1].style.left)");
  await pointer(".bg-block",.3);await button("移除背景");
  assert.equal(await js("document.querySelector('dialog input[type=checkbox]').checked"),false);
  await js("document.querySelector('dialog input[type=checkbox]').click()");await button("确认删除");
  await wait("document.querySelectorAll('.bg-block').length===1");
  assert(await js("parseFloat(document.querySelector('.bg-block').style.left)")<secondStart);
  await history(false);await wait("document.querySelectorAll('.bg-block').length===2");
  assert.equal(await js("parseFloat(document.querySelectorAll('.bg-block')[1].style.left)"),secondStart);
  await history(false);await wait("document.querySelectorAll('.bg-block').length===1");
  await history(true);await wait("document.querySelectorAll('.bg-block').length===2");
  await pointer(".track-item",.5);
  await wait("!document.querySelector('.bg-block[aria-pressed=true]')");
  await deleteKey(".track-item[aria-pressed=true]");await button("确认删除");
  await wait("document.querySelectorAll('.track-item').length===2 && !document.querySelector('.banner.loading')");
  await history(false);await wait("document.querySelectorAll('.track-item').length===3");
  await wait("!document.querySelector('.track-item').disabled && !document.querySelector('.banner.loading')");
  await pointer(".track-item",.5);
  await wait("document.querySelector('.track-item').getAttribute('aria-pressed')==='true' && !document.querySelector('.bg-block[aria-pressed=true]') && Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='分割片段'&&!b.disabled)");
  await button("分割片段");
  await wait("document.querySelectorAll('.track-item').length===4 && document.querySelectorAll('.bg-block').length===2");
  const historyKey=redo=>js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,shiftKey:"+redo+"}))");
  await historyKey(false);await wait("document.querySelectorAll('.track-item').length===3");
  await historyKey(true);await wait("document.querySelectorAll('.track-item').length===4");
  await historyKey(false);await wait("document.querySelectorAll('.track-item').length===3");
  const split=(await saveProject()).backgrounds;
  assert.equal(split[1].offset,split[0].visibleDuration);
  assert.equal(split[1].visibleDuration+split[0].visibleDuration,10);
  await js("document.querySelector('.file-menu summary').click()");await button("关闭项目");
  await wait("!!document.querySelector('.recent-projects button')");
  await shot("recent-projects");
  await js("location.reload()");await wait("!!document.querySelector('.recent-projects button')");
  await js("document.querySelector('.recent-projects button').click()");
  // Backgrounds render before the reopened clip finishes decoding. Wait for
  // restoration to complete before dragging the handles or clicking Save.
  await wait("document.querySelectorAll('.bg-block').length===2 && !document.querySelector('.banner.loading') && document.querySelector('.save-group > button:enabled') && Array.from(document.querySelectorAll('.file-menu button')).some(b=>b.textContent.trim()==='关闭项目'&&!b.disabled)");
  const handles=async(edge,dx)=>{
    const r=await rect(".bg-block i:"+edge+"-child");
    const x=Math.round(r.x+r.width/2),y=Math.round(r.y+r.height/2);
    for(const [type,shift] of [["mouseDown",0],["mouseMove",dx],["mouseUp",dx]]){
      win.webContents.sendInputEvent({type,button:"left",clickCount:1,x:x+shift,y});await sleep(45);
    }
  };
  await handles("first",16);await handles("last",-16);
  const trimmed=(await saveProject()).backgrounds;
  assert.ok(trimmed[0].start>0 && trimmed[0].offset>0 && trimmed[0].visibleDuration<split[0].visibleDuration);
  assert.deepEqual(trimmed[1],split[1]);
  // The main track is blue at six seconds, while the background source is yellow.
  fs.unlinkSync(output);
  await button("导出成片");await js("document.querySelector('.modal .path-row button').click()");await wait("document.querySelector('.modal .path-row input').value.endsWith('result.mp4')");
  await button("开始导出");await wait("!!document.querySelector('.export-done')");await js("document.querySelector('.modal-actions .primary').click()");
  await wait("!document.querySelector('.banner.loading') && !document.querySelector('.modal')");
  for(let i=0;i<200&&!fs.existsSync(output);i++)await sleep(50);
  const frame=require("node:child_process").execFileSync(ffmpegPath(),["-v","error","-ss","6.5","-i",output,
    "-vf","crop=2:2:8:8","-frames:v","1","-pix_fmt","rgb24","-f","rawvideo","-"]);
  assert.ok(frame[0]>180&&frame[1]>180&&frame[2]<80);

  await js("document.querySelector('.interface-language').value='en';document.querySelector('.interface-language').dispatchEvent(new Event('change',{bubbles:true}))");
  await button("Close project");await wait("document.querySelector('.recent-projects')?.innerText.includes('Recent projects')");
  const savedPath=path.join(dir,"project.json"),moved=path.join(dir,"moved.json");
  fs.renameSync(savedPath,moved);
  await js("document.querySelector('.recent-projects button').click()");await wait("!!document.querySelector('.banner.error')");
  const openDialog=dialog.showOpenDialog;
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[moved]});
  await button("Relink");await wait("document.querySelectorAll('.bg-block').length===2");
  dialog.showOpenDialog=openDialog;
  await wait("!Array.from(document.querySelectorAll('.file-menu button')).find(b=>b.textContent==='Close project').disabled");
  const seamState=await js("document.querySelector('.seam-toggle').getAttribute('aria-pressed')");
  await js("document.querySelector('.seam-toggle').click()");
  await wait("document.querySelector('.seam-toggle').getAttribute('aria-pressed')!=="+JSON.stringify(seamState));
  const originalMessage=dialog.showMessageBox;
  dialog.showMessageBox=async()=>({response:2});
  await button("Close project");await sleep(100);assert.equal(await js("document.querySelectorAll('.bg-block').length"),2);
  const saveDialog=dialog.showSaveDialog;
  dialog.showMessageBox=async()=>({response:0});
  dialog.showSaveDialog=async()=>({canceled:false,filePath:path.join(dir,"absent","failed.json")});
  await button("Close project");await wait("!!document.querySelector('.banner.error')");
  assert.equal(await js("document.querySelectorAll('.bg-block').length"),2);
  dialog.showSaveDialog=saveDialog;
  dialog.showMessageBox=async()=>({response:1});
  await button("Close project");await wait("!!document.querySelector('.recent-projects')");
  dialog.showMessageBox=originalMessage;
  await button("Remove from list");await wait("!document.querySelector('.recent-projects')?.textContent.includes('moved.json')");
  assert.ok(fs.existsSync(moved));fs.copyFileSync(moved,savedPath);
  await js("document.querySelector('.interface-language').value='zh-CN';document.querySelector('.interface-language').dispatchEvent(new Event('change',{bubbles:true}))");
  win.setContentSize(1100,700);
  await require("./check-range-speed.cjs")({js,wait,button,shot,saved,dir,pointer});
  await require("./check-batch-edits.cjs")({js,wait,button,shot,saved,dir,sleep});
  win.setContentSize(1440,900);
  await require("./check-free-captions.cjs")({js,wait,button,shot,saved,dir});

  await require("./check-batch-presenter.cjs")({js,wait,button,shot,saved,dir,win});
  if(process.env.ROUGHCUT_VISUAL_REFERENCE){
    const fixture=fs.mkdtempSync(path.join(dir,"landscape-"));
    const names=["01_漓江晨景","02_山峰云海","03_江湾远景"];
    const crops=["420:268:229:51","88:38:14:160","88:38:14:232"];
    sources.length=0;
    for(const [i,name] of names.entries()){
      const dest=path.join(fixture,name+".mp4");sources.push(dest);
      await runFfmpeg(["-loop","1","-i",process.env.ROUGHCUT_VISUAL_REFERENCE,"-f","lavfi","-i","aevalsrc=(0.15+0.08*sin(31*t)+0.06*sin(67*t)+0.04*sin(101*t))*sin(2800*t):s=16000","-vf","crop="+crops[i]+",scale=480:270","-t",String([8,6,5][i]),"-r","12","-pix_fmt","yuv420p","-c:v","libx264","-c:a","aac",dest]);
    }
    await js("location.reload()");await wait("!!document.querySelector('.track-hint')");
    win.setContentSize(1100,772);
    await button("添加素材");await wait("document.querySelectorAll('.asset-card').length===3");
    await shot("library-unselected");
    for(let i=0;i<3;i++){await drag(i);await drop(i+1);}
    const data=await saveProject();
    data.selected=data.clips[1].id;
    data.clips[1].plan.transcript={engine:"fixture",reviewedBy:"fixture",proofread:true,timingSource:"whisper",segments:[
      {id:1,start:1,end:2,text:"我们沿江出发。",reason:"口语重复",verdict:"review",dropped:false},
      {id:2,start:3,end:4.5,text:"嗯，前面就是山峰。",reason:"停顿和语气词",verdict:"review",dropped:false}]};
    await require("./import-test-project.cjs")(js,dir,"山水旅行粗剪.roughcut.json",data);
    await wait("document.querySelector('.project-name').textContent.includes('山水旅行') && !document.querySelector('.banner.loading')");
    await js("document.querySelector('.asset-card').click();document.querySelectorAll('.spoken-tabs button')[2].click()");
    await wait("document.querySelectorAll('.track-item canvas[data-ready]').length===3");await shot("workspace-landscape");
    await context(0);await shot("library-landscape-menu");await js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
    win.setContentSize(1100,700);await shot("workspace-minimum");
    await button("转录");await shot("transcript");await js("document.querySelectorAll('.side-tab')[2].click()");await wait("!!document.querySelector('.caption-editor')");await shot("captions");
  }
  if(process.env.ROUGHCUT_TEST_FULLSCREEN){
    const target=await rect('[aria-label="全屏监看"]');
    for(const type of ["mouseDown","mouseUp"])win.webContents.sendInputEvent({type,button:"left",clickCount:1,x:Math.round(target.x+target.width/2),y:Math.round(target.y+target.height/2)});
    await wait("!!document.fullscreenElement");await shot("fullscreen");
    // macOS completes its native transition after the document fullscreen event.
    await sleep(1000);
    const exit=await rect('[aria-label="全屏监看"]');
    for(const type of ["mouseDown","mouseUp"])win.webContents.sendInputEvent({type,button:"left",clickCount:1,x:Math.round(exit.x+exit.width/2),y:Math.round(exit.y+exit.height/2)});
    await wait("!document.fullscreenElement");
  }
}
(async()=>{
  app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>{
    inspect(win).then(()=>{console.log("PASS track UI, multi-selection, batch rough cut, semantic review, scoped retry, stage isolation and export");app.exit(0);},err=>{console.error(err);app.exit(1);});
  }));
  await import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
})().catch(err=>{console.error(err);app.exit(1);});
