// Pure helpers, loaded before content.js (and by tools/test/extension.test.mjs).
globalThis.TraviataStamp = (() => {
  // The video id of a watch page, otherwise null.
  function videoIdFromUrl(href) {
    const url = new URL(href);
    return url.pathname === '/watch' ? url.searchParams.get('v') : null;
  }

  // Productions that use this video, each with only the pieces and rows that do (a
  // "youtube:" line under a "==" overrides the production's video for that number file).
  function matches(data, videoId) {
    return data.productions
      .map((production) => ({
        production,
        pieces: data.pieces
          .map((p) => ({
            ...p,
            rows: p.rows.filter((r) => (production.sections[r.number]?.video ?? production.video) === videoId),
          }))
          .filter((p) => p.rows.length),
      }))
      .filter((m) => m.pieces.length);
  }

  // The saved time of a row, if any. Line ids repeat between number files.
  const entryOf = (production, row) => {
    const entries = production.sections[row.number]?.entries ?? {};
    return Object.hasOwn(entries, row.ref) ? entries[row.ref] : undefined;
  };

  const knownVideos = (data) => [...new Set(data.productions.flatMap(
    (p) => [p.video, ...Object.values(p.sections).map((s) => s.video)],
  ).filter((v) => v && v !== 'TODO'))];

  // Where to start in a piece: the first row after the last stamped one.
  function resumeRow(rows, production) {
    const last = rows.findLastIndex((row) => entryOf(production, row));
    return Math.min(last + 1, rows.length - 1);
  }

  return { videoIdFromUrl, matches, entryOf, knownVideos, resumeRow };
})();
