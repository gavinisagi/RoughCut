// Validate the visual evidence attached to new feature designs.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = 'openspec/changes';
const folders = path => readdirSync(path, { withFileTypes: true })
  .filter(entry => entry.isDirectory()).map(entry => entry.name);
const read = path => existsSync(path) ? readFileSync(path, 'utf8') : '';
const requested = process.argv.slice(2);
const changes = requested.length ? requested : folders(root).filter(name => {
  const specs = join(root, name, 'specs');
  return name !== 'archive' && existsSync(specs) && folders(specs).some(capability =>
    /^## ADDED Requirements\s*$/m.test(read(join(specs, capability, 'spec.md'))));
});

for (const name of changes) {
  const dir = join(root, name);
  const design = read(join(dir, 'design.md'));
  const images = [...design.matchAll(/!\[([^\]\n]+)\]\((assets\/[\w./-]+\.(?:png|jpe?g|webp|svg))\)/giu)];
  const valid = images.length && images.every(([, alt, path]) => {
    const file = join(dir, path);
    return alt.trim() && !path.split('/').includes('..') &&
      existsSync(file) && statSync(file).isFile() && statSync(file).size > 0;
  });
  const screenshot = /^截图来源[：:][ \t]*\S.+$/m.test(design);
  if ((!screenshot && !/^生成 Skill[：:][ \t]*[\w][\w:/.-]*[ \t]*$/m.test(design)) || !valid) {
    console.error(name + ' — design.md 需要配图来源（生成 Skill 或真实截图）和带说明的本地 assets 图片');
    process.exitCode = 1;
  }
}
