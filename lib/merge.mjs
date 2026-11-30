function toRawPost(pv) {
  return {
    sourceId: pv.id,
    channel: pv.channel,
    mediaType: pv.mediaType,
    timestamp: Date.parse(`${pv.date}T${pv.time || '12:00'}:00+08:00`),
    date: pv.date,
    time: pv.time,
    dateTime: pv.dateTime,
    compactDate: pv.compactDate,
    hour: pv.hour,
    title: pv.title,
    body: pv.body,
    url: pv.url,
    altUrls: pv.altUrls || [],
    topics: pv.topics || [],
    metrics: pv.metrics || {},
    hasLottery: Boolean(pv.hasLottery),
  };
}

function isSamePost(a, b) {
  if (a.sourceId && b.sourceId && a.sourceId === b.sourceId) return true;
  if (a.url && b.url && a.url === b.url) return true;
  if (a.date && b.date && a.date === b.date) {
    const ta = String(a.title || '');
    const tb = String(b.title || '');
    if (ta === tb) return true;
    if (
      ta.length >= 8 &&
      tb.length >= 8 &&
      (ta.includes(tb.slice(0, 8)) || tb.includes(ta.slice(0, 8)))
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Preserve previously captured posts when an upstream source transiently
 * rate-limits or returns empty, without mutating the caller's raw object.
 */
export function mergeWithPreviousSnapshot(raw, prev) {
  const posts = [...(raw?.posts || [])];

  if (prev?.posts?.length) {
    const newByChannel = new Map();
    for (const p of posts) {
      newByChannel.set(p.channel, (newByChannel.get(p.channel) || 0) + 1);
    }
    const hasNewVideos = posts.some((p) => p.mediaType === 'video');

    for (const pv of prev.posts) {
      const shouldPreserve =
        (pv.mediaType === 'video' && !hasNewVideos) ||
        !newByChannel.get(pv.channel);
      if (!shouldPreserve) continue;

      const restored = toRawPost(pv);
      const idx = posts.findIndex((x) => isSamePost(x, restored));
      if (idx >= 0) {
        if (pv.mediaType === 'video' && !hasNewVideos) {
          posts[idx] = restored;
        }
      } else {
        posts.push(restored);
      }
    }

    posts.sort((a, b) => a.timestamp - b.timestamp);
  }

  return {
    ...raw,
    posts,
    count: posts.length,
  };
}
