export const START_MARKER = '<!-- flowkit:start -->';
export const END_MARKER = '<!-- flowkit:end -->';

/** Concatenate rules (already in filename order) into one marker-wrapped block, no trailing newline. */
export function compileRules(rules) {
  return [START_MARKER, rules.map((r) => r.content.trim()).join('\n\n'), END_MARKER].join('\n');
}
