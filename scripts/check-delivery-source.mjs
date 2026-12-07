// Run immediately before packaging a local acceptance or merged build.
import {execFileSync} from "node:child_process";
import {realpathSync} from "node:fs";
import {tmpdir} from "node:os";
import {sep} from "node:path";

const git = (...args) => execFileSync("git", args, {encoding:"utf8"}).trim();
const root = realpathSync(git("rev-parse","--show-toplevel"));
const temporary = [tmpdir(),"/tmp","/var/tmp"].flatMap(path => {
  try { return [realpathSync(path)]; } catch { return []; }
});
const errors = [];
if (temporary.some(path => root === path || root.startsWith(path + sep))) {
  errors.push("请把源码工作树移到持久目录");
}
if (git("status","--porcelain","--untracked-files=all")) errors.push("请先审查并提交源码、规格和验收材料");
if (!git("branch","--show-current")) errors.push("请用具名分支保留交付提交");
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(git("rev-parse","HEAD"));
}
