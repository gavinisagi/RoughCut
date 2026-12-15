import {clipDuration} from "@roughcut/core/pure";
import type {ChapterInput} from "@roughcut/core";
import {displayCues,projectCues} from "./project-captions";
import type {Project} from "./project";

export function chapterInput({clips, captionChanges}: Pick<Project, "clips" | "captionChanges">): ChapterInput {
  const duration = clips.reduce((total, clip) => total + clipDuration(clip), 0);
  const rows = displayCues(projectCues(clips, captionChanges))
    .filter(cue => cue.text.trim() && cue.start >= 0 && cue.start < duration && cue.end > cue.start)
    .map(({start, end, text}, id) => ({id, start, end: Math.min(end, duration), text: text.trim()}));
  return {duration, rows};
}
