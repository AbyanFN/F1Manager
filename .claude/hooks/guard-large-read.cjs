'use strict';

const fs = require('fs');

const GUARDED_SUFFIXES = [
  'src/main.ts',
  'src/ui/gamemenu.ts',
  'src/sim/careerstate.ts',
  'src/scene/racescene.ts',
  'src/style.css',
  'dev_log.md',
  'changelog.md',
  'agent_task_offtrack_systems.md',
  'agent_task_v2_career_ecosystem.md',
  'agent_task_v3_offtrack_realism.md',
  'agent_task_v4_polish_and_immersion.md',
];

function isGuardedPath(rawPath) {
  if (typeof rawPath !== 'string' || !rawPath) return false;
  const normalized = rawPath.replace(/\\/g, '/').toLowerCase();
  return GUARDED_SUFFIXES.some((suffix) => {
    if (normalized === suffix) return true;
    return normalized.endsWith('/' + suffix);
  });
}

try {
  const inputText = fs.readFileSync(0, 'utf8');
  if (!inputText || !inputText.trim()) process.exit(0);

  const payload = JSON.parse(inputText);
  const toolInput = payload && payload.tool_input;
  if (!toolInput || typeof toolInput !== 'object') process.exit(0);

  const filePath = toolInput.file_path || toolInput.path || '';
  const limit = toolInput.limit;

  if (isGuardedPath(filePath) && (typeof limit !== 'number' || limit > 250)) {
    const out = {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason:
          'File besar (>2.000 baris / log panjang). Gunakan Grep atau cek docs/CODE_MAP.md dulu, lalu Read dengan offset dan limit <= 200 (atau delegasikan ke subagent monolith-scout).',
      },
    };
    process.stdout.write(JSON.stringify(out) + '\n');
  }
  process.exit(0);
} catch (_err) {
  // Fail-open on malformed stdin
  process.exit(0);
}
