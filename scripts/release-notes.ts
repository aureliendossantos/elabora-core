// A GitHub Release's notes hold at most 125,000 characters: a version's changelog section longer than that is cut
// at the last whole line that fits, followed by a link to the whole changelog at the release's tag.
export const NOTES_LIMIT = 125_000;

export function releaseNotes(section: string, changelog: string, limit = NOTES_LIMIT): string {
  if (section.length <= limit) return section;
  const more = `\n\n…\n\nThe full list of changes is in [CHANGELOG.md](${changelog}).\n`;
  const room = section.lastIndexOf('\n', limit - more.length);
  return `${section.slice(0, Math.max(room, 0))}${more}`;
}
