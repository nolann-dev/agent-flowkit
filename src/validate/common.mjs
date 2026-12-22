export const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MAX_NAME = 64;
export const MAX_DESCRIPTION = 1024;
export const TEMPLATE_TOKEN_RE = /\{\{[^{}\n]*\}\}/;

/** Push name issues: string, ≤ 64 chars, lowercase/digits/single hyphens, equals expected. */
export function checkName(issues, file, name, expected) {
  if (typeof name !== 'string' || name === '') {
    issues.push({ file, field: 'name', message: 'is required' });
    return;
  }
  if (name.length > MAX_NAME) issues.push({ file, field: 'name', message: `must be at most ${MAX_NAME} characters` });
  if (!NAME_RE.test(name)) {
    issues.push({ file, field: 'name', message: 'must use lowercase letters, digits, and single hyphens' });
  }
  if (name !== expected) issues.push({ file, field: 'name', message: `must equal "${expected}"` });
}

/** Push description issues: one-line string, non-empty, ≤ 1024 chars. */
export function checkDescription(issues, file, description) {
  if (typeof description !== 'string' || description.trim() === '') {
    issues.push({ file, field: 'description', message: 'must be a non-empty one-line string' });
    return;
  }
  if (description.length > MAX_DESCRIPTION) {
    issues.push({ file, field: 'description', message: `must be at most ${MAX_DESCRIPTION} characters` });
  }
}
