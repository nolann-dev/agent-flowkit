import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as SkillFilesystem from '@deepseek-ai/dsh-skill-filesystem'

export const name = 'agent-flowkit'
export const inject = ['systemPrompt']

export function apply(ctx) {
  ctx.plugin(SkillFilesystem, {
    providerName: 'agent-flowkit',
    includeDefaultRoots: false,
    watch: false,
    bundledSkillDir: fileURLToPath(new URL('../../skills', import.meta.url)),
  })
  ctx.systemPrompt.section({
    name: 'agent-flowkit:rules',
    order: 100, // After the deployment persona, before plan and tool policies.
    interpolate: false,
    text: fs.readFileSync(new URL('../../dist/rules/AGENTS.block.md', import.meta.url), 'utf8').trim(),
  })
}
