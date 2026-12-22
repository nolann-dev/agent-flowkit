import { fileURLToPath } from 'node:url'
import * as SkillFilesystem from '@deepseek-ai/dsh-skill-filesystem'

export const name = 'agent-flowkit'

export function apply(ctx) {
  ctx.plugin(SkillFilesystem, {
    providerName: 'agent-flowkit',
    includeDefaultRoots: false,
    watch: false,
    bundledSkillDir: fileURLToPath(new URL('../../skills', import.meta.url)),
  })
}
