// Production desktop with synthetic video, speech and model responses.
const {app, ipcMain, dialog} = require("electron");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "roughcut-chapters-"));
app.setPath("userData", path.join(temp, "profile"));
app.disableHardwareAcceleration();
app.commandLine.appendSwitch("force-device-scale-factor", "1");
process.env.ROUGHCUT_HIDDEN_TEST = "1";
if (process.platform === "darwin") app.setActivationPolicy("prohibited");

const input = path.join(temp, "potting.mp4");
const saved = path.join(temp, "chapters.roughcut.json");
dialog.showOpenDialog = async () => ({canceled: false, filePaths: [input]});
dialog.showSaveDialog = async () => ({canceled: false, filePath: saved});
dialog.showMessageBox = async () => ({response: 1});

const fixtures = [
  {id: 1, start: 0, end: 2, text: "先准备花盆和土壤。"},
  {id: 2, start: 28, end: 30, text: "取苗、填土并轻轻压实。"},
  {id: 3, start: 72, end: 74, text: "换盆后注意浇水和光照。"},
];
const topics = [
  ["准备工具", "介绍花盆和土壤。"],
  ["换盆步骤", "展示取苗、填土和压实。"],
  ["后续养护", "说明浇水和光照。"],
];
const calls = [];
let lastInput, copied, response = "ready", release, cancelled;
let parseChapters;
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.on("chapters:cancel", (_event, id) => { cancelled = id; });
ipcMain.handle = (channel, callback) => handle(channel, async (event, ...args) => {
  if (channel === "asr:available" || channel === "asr:codex-available") return true;
  if (channel === "asr:test-llm") return {ok: true};
  if (channel === "asr:transcribe") return {engine: "fixture", segments: fixtures};
  if (channel === "asr:proofread") return {boundaries: [], fixes: {}};
  if (channel === "speech:anchors") {
    calls.push("review");
    return [];
  }
  if (channel === "captions:group") {
    calls.push("group");
    return {ends:args[1].required,glue:[],marks:[]};
  }
  if (channel === "chapters:analyze") {
    const [id, snapshot] = args;
    lastInput = snapshot;
    calls.push("chapters");
    if (response === "error") throw Error("合成模型失败");
    if (response === "pending") await new Promise(resolve => { release = () => { resolve(); return id; }; });
    const chapters = response === "single" ? [] : topics.slice(0, snapshot.rows.length).map(([title, summary], index) =>
      ({id: snapshot.rows[index].id, title, summary}));
    return parseChapters(JSON.stringify({
      status: chapters.length ? "ready" : "insufficient",
      last: snapshot.rows.at(-1).id, chapters
    }), snapshot);
  }
  if (channel === "chapters:copy") { copied = args[0]; return; }
  return callback(event, ...args);
});

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function run(win) {
  const core = await import("@roughcut/core");
  parseChapters = core.parseChapters;
  await core.runFfmpeg(["-f", "lavfi", "-i", "testsrc2=s=320x180:r=8",
    "-f", "lavfi", "-i", "sine=frequency=550:sample_rate=16000", "-t", "75",
    "-c:v", "libx264", "-c:a", "aac", input]);
  const js = code => win.webContents.executeJavaScript(code);
  const wait = async code => {
    for (let i = 0; i < 250; i++) {
      if (await js(code)) return;
      await sleep(40);
    }
    throw Error(code);
  };
  const button = label => `Array.from(document.querySelectorAll('button')).find(b => b.getClientRects().length && b.textContent.trim() === ${JSON.stringify(label)})`;
  const click = async label => {
    await wait(`!!${button(label)} && !${button(label)}.disabled`);
    await js(button(label) + ".click()");
  };
  const has = text => wait(`document.body.innerText.includes(${JSON.stringify(text)})`);
  const importProject = (name, data) => require("./import-test-project.cjs")(js, temp, name, data);
  await js("localStorage.setItem('roughcut-settings', JSON.stringify({reviewProvider: 'codex'})); location.reload()");
  await wait("!!document.querySelector('.project-library header button')");
  await js("document.querySelector('.project-library header button').click()");
  await wait("!!document.querySelector('.asset-card') && !document.querySelector('.asset-duration').textContent.includes('准备中')");
  await js("document.querySelector('.asset-card').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true}))");
  await wait("!!document.querySelector('.asset-menu button')");
  await js("document.querySelector('.asset-menu button').click()");
  await wait("document.querySelectorAll('.track-item').length === 1 && !document.querySelector('.banner.loading')");
  await click("章节");
  await has("暂无可用字幕");
  assert.deepEqual(calls, []);

  // A chapter failure keeps the completed review accessible.
  response = "error";
  await click("快捷");
  await click("一键口播剪辑");
  await has("已完成");
  assert.deepEqual(calls, ["review", "group", "chapters"]);
  await click("查看结果");
  await js("document.querySelector('.fine-inspector .ai-details:not([open]) > summary')?.click()");
  await click("审查");
  await has("已自动剪除 0 处");
  await click("章节");
  await has("章节分析失败");

  response = "ready";
  await click("重新分析章节");
  await has("后续养护");
  assert.deepEqual(lastInput.rows.map(row => row.start), [0, 28, 72]);
  await js("document.querySelectorAll('.chapter-rows button')[1].click()");
  await wait("document.querySelector('.chapter-rows button[aria-pressed=true] time')?.textContent === '00:28'");
  await wait("document.querySelector('.timecode')?.textContent.includes('00:28')");
  await click("复制章节");
  await has("已复制");
  assert.match(copied, /00:00 准备工具\n介绍花盆和土壤。\n\n00:28 换盆步骤\n展示取苗、填土和压实。\n\n01:12 后续养护/);
  const evidence = process.env.ROUGHCUT_CHAPTER_EVIDENCE;
  if (evidence) {
    await win.webContents.capturePage(undefined, {stayHidden: true, stayAwake: true});
    await sleep(350);
    const image = await win.webContents.capturePage(undefined, {stayHidden: true, stayAwake: true});
    assert.ok(!image.isEmpty());
    fs.writeFileSync(evidence, image.toPNG());
  }

  await click("保存项目");
  for (let i = 0; i < 100 && !fs.existsSync(saved); i++) await sleep(30);
  const persisted = JSON.parse(fs.readFileSync(saved, "utf8"));
  assert.deepEqual(persisted.chapterRecord.chapters.map(row => row.start), [0, 28, 72]);
  await importProject("reopened.roughcut.json", persisted);
  await click("章节");
  await has("换盆步骤");

  // A reordered, cut and retimed project uses authored captions and final seconds.
  const source = persisted.clips[0];
  const baseline = core.uncutPlan(persisted.assets[0].media, source.plan.params);
  const transcript = rows => ({engine: "fixture", reviewedBy: null, timingSource: "whisper", segments: rows.map(row => ({...row, dropped: false}))});
  let first = {...baseline, transcript: transcript(fixtures.slice(0, 2))};
  first = core.addManualCut(first, 4, 8);
  const second = {...baseline, transcript: transcript([{id: 4, start: 2, end: 3, text: "另一段素材"}])};
  const revised = {...persisted, clips: [
    {...source, plan: first, speeds: [{start: 8, end: 28, rate: 2}]},
    {id: "part-two", asset: source.asset, plan: second}
  ], captionChanges: {notes: [{key: "note", start: 10, end: 11, text: "手写字幕"}],
    removed: [{clip: source.id, id: 2, start: 28, end: 30}]}};
  await importProject("revised.roughcut.json", revised);
  await click("章节");
  await has("章节已过期");
  await wait("document.querySelector('.chapter-rows button').disabled");
  response = "single";
  await click("重新分析章节");
  await has("内容不足以分章");
  assert.deepEqual(lastInput.rows.map(({start, text}) => [start, text]), [
    [0, "先准备花盆和土壤。"], [10, "手写字幕"], [63, "另一段素材"]
  ]);

  response = "pending";
  await click("重新分析章节");
  await has("正在分析章节");
  await importProject("new-project.roughcut.json", {...persisted, chapterRecord: undefined});
  const id = release();
  assert.equal(cancelled, id);
  await click("章节");
  await wait("!document.querySelector('.chapter-rows') && !document.querySelector('.chapter-status p')");
  console.log("PASS chapter workflow, failure isolation, seek, copy, reopen, projected subtitles and cancelled stale response");
}
app.once("browser-window-created", (_, win) => win.webContents.once("did-finish-load", () => {
  void run(win).then(() => app.exit(0), error => { console.error(error); app.exit(1); });
}));
app.on("quit", () => fs.rmSync(temp, {recursive: true, force: true}));
void import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
