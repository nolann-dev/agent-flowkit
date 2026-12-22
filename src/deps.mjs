export function requiredSuperpowers(manifest, selectedRepo) {
  const peers = selectedRepo.skills.flatMap(({ name }) => manifest.skills[name]?.uses?.superpowers ?? []);
  return [...new Set(peers)].sort();
}

export function dependencyWarnings(manifest, selectedRepo) {
  const skills = new Set(selectedRepo.skills.map((skill) => skill.name));
  const agents = new Set(selectedRepo.agents.map((agent) => agent.name));
  const warnings = [];
  for (const name of skills) {
    const { uses } = manifest.skills[name] ?? {};
    for (const agent of uses?.agents ?? []) {
      if (!agents.has(agent)) warnings.push(`${name}: agent ${agent} is not selected → that step runs inline in the current session`);
    }
    for (const other of uses?.skills ?? []) {
      if (!skills.has(other)) warnings.push(`${name}: skill ${other} is not selected → ${name} will say so and offer an installed alternative`);
    }
  }
  const router = Object.keys(manifest.skills).find((name) => manifest.skills[name].router);
  if (selectedRepo.rules.length > 0 && router && !skills.has(router)) {
    warnings.push(`rules are installed without the ${router} router → routing guidance in the rules cannot load a circle`);
  }
  return warnings;
}
