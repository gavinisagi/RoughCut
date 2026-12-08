// Run with Electron from the repository root after building the desktop workspace.
const {app, dialog} = require("electron");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const dir = process.env.ROUGHCUT_LANGUAGE_PROFILE;
assert.ok(dir, "Set ROUGHCUT_LANGUAGE_PROFILE to a dedicated test directory");
process.env.ROUGHCUT_HIDDEN_TEST = "1";
app.setPath("userData", dir);
if (process.platform === "darwin") app.setActivationPolicy("prohibited");
app.disableHardwareAcceleration();
const asset = path.join(dir, "剪辑示例.mp4");
fs.mkdirSync(dir, {recursive:true});
fs.copyFileSync("docs/examples/Studio-take.mp4", asset);
dialog.showOpenDialog = async () => ({canceled:false,filePaths:[asset]});
const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function inspect(win) {
  win.webContents.setBackgroundThrottling(false);
  win.setContentSize(1440,900);
  const js = code => win.webContents.executeJavaScript(code);
  async function wait(code) {
    for (let i=0;i<150;i++) { if (await js("Boolean("+code+")")) return; await sleep(60); }
    throw Error("Timed out: "+code);
  }
  const click = label => js("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes("+JSON.stringify(label)+")).click()");
  async function choose(language) {
    await js(`{const el=document.querySelector('.interface-language');el.value=${JSON.stringify(language)};el.dispatchEvent(new Event('change',{bubbles:true}));}`);
    await wait(`document.documentElement.lang===${JSON.stringify(language)}`);
  }
  await wait("document.querySelector('.interface-language')");
  if (process.argv.includes("--verify-relaunch")) {
    assert.equal(await js("document.documentElement.lang"),"en");
    await wait("document.body.innerText.includes('Import media')");
    await choose("zh-CN");
    await wait("document.body.innerText.includes('导入口播素材')");
    return;
  }
  assert.equal(await js("document.documentElement.lang"),"zh-CN");
  await click("添加素材");
  await wait("document.querySelector('.asset-card')");
  await js("window.transfer=new DataTransfer();document.querySelector('.asset-card').dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:transfer}));document.querySelector('.track-sheet').dispatchEvent(new DragEvent('dragover',{bubbles:true,dataTransfer:transfer}))");
  await wait("document.querySelector('.track-ghost')");
  await js("document.querySelector('.track-sheet').dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:transfer}));document.querySelector('.asset-card').dispatchEvent(new DragEvent('dragend',{bubbles:true}))");
  await wait("document.querySelector('.track-item') && !document.querySelector('.banner.loading')");
  await choose("en");
  await wait("document.body.innerText.includes('Save project') && document.body.innerText.includes('Media library')");
  assert.ok(await js("document.querySelector('.track-item').textContent.includes('剪辑示例.mp4')"));
  await click("Advanced settings");
  await click("Tighten pauses");
  await wait("document.body.innerText.includes('Minimum pause')");
  await sleep(400);
  if(process.env.ROUGHCUT_LANGUAGE_SCREENSHOT) {
    const image=await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});
    assert.ok(!image.isEmpty());
    fs.writeFileSync(process.env.ROUGHCUT_LANGUAGE_SCREENSHOT,image.toJPEG(85));
  }
  await click("Export video");
  await click("Subtitles only");
  await wait(`document.querySelector('input[aria-label="Subtitle filename"]')`);
  await click("Cancel");
  await js("document.querySelector('.file-menu summary').click()");
  await click("Settings");
  await click("Local transcription");
  await wait("document.body.innerText.includes('Transcription language')");
  assert.equal(await js("Array.from(document.querySelectorAll('.settings-dialog label')).find(el=>el.textContent.includes('Transcription language')).querySelector('input').value"),"auto");
}
app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>{
  inspect(win).then(()=>{console.log("PASS interface language");app.exit(0);},e=>{console.error(e);app.exit(1);});
}));
import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
