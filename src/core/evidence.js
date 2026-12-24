'use strict';

// Conservative Markdown evidence extraction. The engine recognizes explicit,
// inspectable claims, not their truth; external verification is out of scope.
function claimLines(ctx, names) {
  const paths = [...new Set(names.flatMap(name => [name, 'docs/' + name]))];
  const rows = [];
  for (const name of paths) {
    const file = ctx.findFile ? ctx.findFile(name) : name;
    if (!file) continue;
    const content = ctx.readFile(file);
    if (!content) continue;
    let fence = null;
    let comment = false;
    let excludedLevel = 0;
    let section = '';
    content.split(/\r?\n/).forEach((raw, i) => {
      const trimmed = raw.trim();
      if (comment) {
        if (trimmed.includes('-->')) comment = false;
        return;
      }
      if (trimmed.includes('<!--')) {
        comment = !trimmed.includes('-->');
        return;
      }
      const marker = trimmed.match(/^(\x60{3,}|~{3,})/);
      if (marker) {
        if (!fence) fence = marker[1][0];
        else if (marker[1][0] === fence) fence = null;
        return;
      }
      if (fence) return;
      const heading = trimmed.match(/^(#{1,6})\s+(.+)/);
      if (heading) {
        const level = heading[1].length;
        section = heading[2];
        if (excludedLevel && level <= excludedLevel) excludedLevel = 0;
        if (!excludedLevel && /\b(?:examples?|tutorial|templates?|rubric|scoring|score history|round-specific|how agents use|configuration|quick start|commands|table of contents|ecosystem|the three dimensions|design principles|tools)\b/i.test(heading[2])) excludedLevel = level;
        return;
      }
      if (excludedLevel || !trimmed || /^\||^>|^<|^\s*\[!/.test(trimmed)) return;
      const text = trimmed.replace(/^[-*+]\s+|^\d+\.\s+/, '').replace(/[*_]/g, '');
      if (/\b(?:for example|e\.g\.|placeholder|tbd|todo|insert here|investors (?:expect|want|look for)|checks? (?:for|whether)|sample data)\b/i.test(text)) return;
      rows.push({ file, line: i + 1, text, section });
    });
  }
  return rows;
}

function isUnrealized(text) {
  return /\b(?:no|not|never|zero|without|lack(?:s|ing)?|unproven|unknown|hypothetical|lost|losing|declined|decline|decreased|target(?:ing)?|goal|projected|forecast|planned|aim(?:s|ing)? to|hope to|will|could|would|expect(?:ed)? to)\b/i.test(text);
}

module.exports = { claimLines, isUnrealized };
