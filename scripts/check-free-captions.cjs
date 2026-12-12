// Exercise project-time captions on two clips without a speech transcript.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {execFileSync}=require("node:child_process");
const {dialog}=require("electron");

module.exports=async function checkFreeCaptions({js,wait,button,shot,saved,dir}){
  const fixture=structuredClone(saved);
  for(const clip of fixture.clips)delete clip.plan.transcript;
  await require("./import-test-project.cjs")(js,dir,"captions.json",fixture);
  await js("Array.from(document.querySelectorAll('.spoken-tabs button')).find(b=>b.textContent==='字幕').click()");
  await button("添加字幕");
  const field=async(selector,value)=>{
    await js(`{const el=document.querySelector(${JSON.stringify(selector)});el.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));}`);
    await js(`document.querySelector(${JSON.stringify(selector)}).dispatchEvent(new FocusEvent("focusout",{bubbles:true}))`);
  };
  await field("[aria-label=字幕文字]","TEST");
  await field("[aria-label=结束时间]","14");
  await field("[aria-label=开始时间]","2");
  await field("[aria-label=结束时间]","7");
  await js("document.querySelector('.caption-times button').click()");
  await wait("document.querySelector('.subtitle-overlay span')?.textContent==='TEST'");
  await shot("free-captions");
  await button("保存项目");await wait("document.querySelector('.project-name').textContent.includes('project')");
  const data=JSON.parse(fs.readFileSync(path.join(dir,"project.json"),"utf8"));
  assert.deepEqual(data.captionChanges.notes.map(c=>[c.text,c.start,c.end]),[["TEST",2,7]]);
  await require("./import-test-project.cjs")(js,dir,"roundtrip.json",data);
  const target=path.join(dir,"authored.mp4"),original=dialog.showSaveDialog;
  dialog.showSaveDialog=async(_,opts)=>({canceled:false,filePath:opts.defaultPath.endsWith(".srt")?path.join(dir,"authored.srt"):target});
  try{
    await button("导出成片");await button("仅字幕");await button("导出字幕");
    await wait("!!document.querySelector('.modal')?.textContent.includes('字幕已导出')");
    assert.match(fs.readFileSync(path.join(dir,"authored.srt"),"utf8"),/00:00:02,000 --> 00:00:07,000\nTEST/);
    await js("document.querySelector('.modal-actions .primary').click()");
    const render=async()=>{
      await button("导出成片");
      await js("document.querySelector('.modal .path-row button').click()");
      await wait("document.querySelector('.modal .path-row input').value.endsWith('authored.mp4')");
      await js("for(const [i,v] of ['23','fast'].entries()){const e=document.querySelectorAll('.export-options select')[i];e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));}");
      if(!fs.existsSync(target)){
        await field(".modal .path-row input","Studio-export.mp4");
        await shot("full-track-export");
        await field(".modal .path-row input",target);
      }
      await button("开始导出");await wait("!!document.querySelector('.export-done')");
      await js("document.querySelector('.modal-actions .primary').click()");
    };
    await render();
    const {ffmpegPath,probeMedia}=await import("@roughcut/core");
    const pixels=t=>execFileSync(ffmpegPath(),["-v","error","-ss",String(t),"-i",target,"-vf","crop=iw:ih/3:0:2*ih/3","-frames:v","1","-pix_fmt","rgb24","-f","rawvideo","-"]);
    const times=[1,3,6,8],before=times.map(pixels);
    const length=(await probeMedia(target)).durationSec;
    assert.ok(fs.readFileSync(target).includes(Buffer.from("crf=23.0")),"Final H.264 stream must contain the selected CRF");
    await js("Array.from(document.querySelectorAll('.spoken-tabs button')).find(b=>b.textContent==='字幕').click()");
    await button("删除字幕");await wait("!document.querySelector('.caption-row')");
    await render();
    assert.equal((await probeMedia(target)).durationSec,length);
    for(const [i,t] of times.entries()){
      const after=pixels(t);
      const changed=after.reduce((n,v,j)=>n+Number(Math.abs(v-before[i][j])>45),0);
      assert.ok(t>=2&&t<7?changed>10:changed<10,"Caption pixels at "+t+": "+changed);
    }
    await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true}))");
    await wait("document.querySelector('[aria-label=字幕文字]')?.value==='TEST'");
    const toggle=language=>js(`{const el=document.querySelector('.interface-language');el.value=${JSON.stringify(language)};el.dispatchEvent(new Event('change',{bubbles:true}))}`);
    await toggle("en");await wait(`!!document.querySelector('[aria-label="Caption text"]')`);
    assert.ok(await js("Array.from(document.querySelectorAll('.caption-editor button')).some(b=>b.textContent==='Add caption')"));
    await toggle("zh-CN");
    const repeated=structuredClone(fixture.clips[0]);
    repeated.plan.transcript={engine:"fixture",reviewedBy:"fixture",proofread:true,segments:[
      {id:1,start:0,end:1,text:"甲",dropped:false},{id:2,start:1,end:2,text:"乙丙",dropped:false},
      {id:3,start:2,end:3,text:"丁戊",dropped:false,words:[{text:"丁",start:2,end:2.5},{text:"戊",start:2.5,end:3}]}],
      boundaries:[{previous:1,next:2,prefix:"乙",accepted:false},{previous:2,next:3,prefix:"丁",accepted:false}]};
    await require("./import-test-project.cjs")(js,dir,"repeat.json",{...fixture,selected:repeated.id,
      clips:[repeated,{...repeated,id:"another-instance"}]});
    await js("Array.from(document.querySelectorAll('.spoken-tabs button')).find(b=>b.textContent==='AI 剪辑').click()");
    await wait("!!document.querySelector('.bulk-adopt')");
    await js("document.querySelector('.bulk-adopt').click()");
    await wait("document.querySelector('.bulk-adopt').disabled && document.querySelector('.bulk-adopt').textContent==='待手动确认'");
    await js("Array.from(document.querySelectorAll('.spoken-tabs button')).find(b=>b.textContent==='字幕').click()");
    await wait("document.querySelectorAll('[aria-label=字幕文字]').length===6");
    await button("删除字幕");await wait("document.querySelectorAll('[aria-label=字幕文字]').length===5");
    assert.equal(await js("Array.from(document.querySelectorAll('[aria-label=字幕文字]')).filter(e=>e.value==='甲').length"),1);
  }finally{dialog.showSaveDialog=original;}

  const source=fixture.clips[0], media=fixture.assets.find(a=>a.id===source.asset).media;
  const {uncutPlan}=await import("@roughcut/core");
  const plan=uncutPlan(media,source.plan.params);
  plan.transcript={engine:"fixture",reviewedBy:null,timingSource:"whisper",segments:[
    {id:1,start:4.22,end:7.3,text:"先准备一个适合的",dropped:false},
    {id:2,start:7.47,end:8.28,text:"花盆",dropped:false},
  ]};
  const mergeFixture={...fixture,selected:source.id,clips:[{id:source.id,asset:source.asset,plan}],captionChanges:undefined};
  const reopen=async(name,data)=>{
    await require("./import-test-project.cjs")(js,dir,name,data);
    await js("Array.from(document.querySelectorAll('.spoken-tabs button')).find(b=>b.textContent==='字幕').click()");
  };
  const rows="document.querySelectorAll('.caption-row')";
  const texts=expected=>wait(`JSON.stringify(Array.from(${rows}, row=>row.querySelector('input').value))===${JSON.stringify(JSON.stringify(expected))}`);
  const merge=()=>js(`${rows}[1].querySelector('.caption-merge').click()`);
  const key=redo=>js(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,shiftKey:${redo}}))`);
  await reopen("merge-caption.json",mergeFixture);
  await texts(["先准备一个适合的","花盆"]);
  assert.ok(await js(`${rows}[0].querySelector('.caption-merge').disabled`));
  await field(".caption-search input","花盆");
  await texts(["花盆"]);
  assert.ok(await js(`${rows}[0].querySelector('.caption-merge').disabled`));
  await field(".caption-search input","");
  await texts(["先准备一个适合的","花盆"]);
  await js(`${rows}[1].querySelector('.caption-times button').click()`);
  await wait("document.querySelector('.subtitle-overlay span')?.textContent==='花盆'");
  await shot("subtitle-merge-before");

  await merge();
  await texts(["先准备一个适合的花盆"]);
  await wait("document.querySelector('.subtitle-overlay span')?.textContent==='先准备一个适合的花盆'");
  assert.equal(await js(`${rows}[0].querySelector('[aria-label=开始时间]').value`),"0:04.220");
  assert.equal(await js(`${rows}[0].querySelector('[aria-label=结束时间]').value`),"0:08.280");
  await shot("subtitle-merge-after");
  await key(false);
  await texts(["先准备一个适合的","花盆"]);
  assert.equal(await js(`${rows}[0].querySelector('[aria-label=结束时间]').value`),"0:07.300");
  assert.equal(await js(`${rows}[1].querySelector('[aria-label=结束时间]').value`),"0:08.280");
  await key(true);
  await texts(["先准备一个适合的花盆"]);

  const projectPath=path.join(dir,"project.json");
  const previous=fs.statSync(projectPath).ino;
  await button("保存项目");
  for(let i=0;i<200 && fs.statSync(projectPath).ino===previous;i++){
    await new Promise(resolve=>setTimeout(resolve,30));
  }
  const merged=JSON.parse(fs.readFileSync(projectPath,"utf8"));
  assert.deepEqual(merged.clips[0].plan.cuts,plan.cuts);
  assert.deepEqual(merged.clips[0].plan.transcript,plan.transcript);
  await reopen("merge-roundtrip.json",merged);
  await texts(["先准备一个适合的花盆"]);
  const srt=path.join(dir,"merged.srt");
  dialog.showSaveDialog=async()=>({canceled:false,filePath:srt});
  try {
    await button("导出成片");await button("仅字幕");await button("导出字幕");
    await wait("!!document.querySelector('.modal')?.textContent.includes('字幕已导出')");
    assert.equal(fs.readFileSync(srt,"utf8").trim(),"1\n00:00:04,220 --> 00:00:08,280\n先准备一个适合的花盆");
    await js("document.querySelector('.modal-actions .primary').click()");
  } finally {dialog.showSaveDialog=original;}

  const overlap={...mergeFixture,clips:[{...mergeFixture.clips[0],plan:{...plan,
    transcript:{...plan.transcript,segments:[]}}}],captionChanges:{removed:[],notes:[
    {key:"a",start:1,end:3,text:"rough"},{key:"b",start:2,end:2.5,text:"cut"},
  ]}};
  await reopen("merge-overlap.json",overlap);
  await texts(["rough","cut"]);
  await merge();
  await texts(["rough cut"]);
  assert.equal(await js(`${rows}[0].querySelector('[aria-label=结束时间]').value`),"0:03.000");
};
