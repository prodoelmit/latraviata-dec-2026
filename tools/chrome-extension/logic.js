// Pure helpers, loaded before content.js (and by tools/test/extension.test.mjs).
globalThis.TraviataStamp = (() => {
  // The video id of a watch page, otherwise null.
  function videoIdFromUrl(href) {
    const url = new URL(href);
    return url.pathname === '/watch' ? url.searchParams.get('v') : null;
  }

  // Productions that use this video, each with only the numbers that do (a
  // "youtube:" line under a "==" overrides the production's video for that number).
  function matches(data, videoId) {
    return data.productions
      .map((production) => ({
        production,
        numbers: data.numbers.filter((n) => (production.sections[n.key]?.video ?? production.video) === videoId),
      }))
      .filter((m) => m.numbers.length);
  }

  const knownVideos = (data) => [...new Set(data.productions.flatMap(
    (p) => [p.video, ...Object.values(p.sections).map((s) => s.video)],
  ).filter((v) => v && v !== 'TODO'))];

  // Where to start in a number: the first row after the last stamped one.
  function resumeRow(rows, entries) {
    const last = rows.findLastIndex((row) => Object.hasOwn(entries, row.ref));
    return Math.min(last + 1, rows.length - 1);
  }

  return { videoIdFromUrl, matches, knownVideos, resumeRow };
})();
