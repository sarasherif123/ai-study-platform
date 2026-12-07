const axios = require('axios');
const VideoRecommendation = require('../models/VideoRecommendation');
const { planVideoRecommendations } = require('./aiClient');

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function normalizeKey(topic, courseCode = '') {
  return `${String(courseCode || '').trim().toLowerCase()}::${String(topic || '').trim().toLowerCase()}`;
}

function buildSmartSearchCards(queries, topic, courseLabel) {
  const labels = [
    `Visual Walkthrough: ${topic}`,
    `Worked Examples & Problem Solving: ${topic}`,
    `Quick Revision Lecture: ${topic}`,
  ];

  return queries.map((query, idx) => ({
    videoId: '',
    title: labels[idx] || `YouTube Tutorials: ${topic}`,
    channelTitle: 'YouTube Search (Verified Query)',
    description: `Curated AI search query${courseLabel ? ` for ${courseLabel}` : ''}: "${query}"`,
    thumbnailUrl: '',
    url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
    embedUrl: '',
    query,
    isSearchFallback: true,
  }));
}

async function fetchYouTubeVideos(queries, apiKey) {
  const seenIds = new Set();
  const collected = [];

  for (const query of queries.slice(0, 2)) {
    const resp = await axios.get('https://www.googleapis.com/youtube/v3/search', {
      params: {
        part: 'snippet',
        q: query,
        type: 'video',
        maxResults: 3,
        videoEmbeddable: 'true',
        safeSearch: 'strict',
        relevanceLanguage: 'en',
        key: apiKey,
      },
      timeout: 12000,
    });

    const items = resp.data?.items || [];
    for (const item of items) {
      const videoId = item.id?.videoId;
      if (!videoId || seenIds.has(videoId)) continue;
      seenIds.add(videoId);
      const snippet = item.snippet || {};
      collected.push({
        videoId,
        title: snippet.title || query,
        channelTitle: snippet.channelTitle || 'YouTube',
        description: snippet.description || '',
        thumbnailUrl: snippet.thumbnails?.medium?.url || snippet.thumbnails?.default?.url || '',
        url: `https://www.youtube.com/watch?v=${videoId}`,
        embedUrl: `https://www.youtube.com/embed/${videoId}`,
        query,
        isSearchFallback: false,
      });
      if (collected.length >= 4) break;
    }
    if (collected.length >= 4) break;
  }

  return collected;
}

/**
 * Recommend YouTube videos & AI study tips for a weak topic.
 * Uses YouTube Data API v3 when YOUTUBE_API_KEY is set, and falls back to non-hallucinated AI search cards.
 */
async function getRecommendationsForWeakTopic({
  topic,
  courseCode = '',
  courseName = '',
  contextText = '',
  forceRefresh = false,
}) {
  const cleanTopic = String(topic || '').trim();
  const cacheKey = normalizeKey(cleanTopic, courseCode);
  const youtubeKey = (process.env.YOUTUBE_API_KEY || '').trim();

  if (!forceRefresh) {
    const cached = await VideoRecommendation.findOne({ cacheKey }).lean();
    if (cached) {
      const age = Date.now() - new Date(cached.cachedAt).getTime();
      const shouldUpgradeToApi = Boolean(youtubeKey) && cached.source !== 'youtube_api';
      if (age < CACHE_TTL_MS && !shouldUpgradeToApi) {
        return cached;
      }
    }
  }

  const plan = await planVideoRecommendations({
    topic: cleanTopic,
    courseCode,
    courseName,
    contextText,
  });

  const courseLabel = [courseCode, courseName].filter(Boolean).join(' — ');
  let videos = [];
  let source = 'smart_search_fallback';

  if (youtubeKey) {
    try {
      videos = await fetchYouTubeVideos(plan.suggestedQueries, youtubeKey);
      if (videos.length > 0) {
        source = 'youtube_api';
      }
    } catch (err) {
      console.warn('[YouTubeService] YouTube Data API failed, using smart search fallback:', err.message);
    }
  }

  if (videos.length === 0) {
    videos = buildSmartSearchCards(plan.suggestedQueries, cleanTopic, courseLabel);
    source = 'smart_search_fallback';
  }

  const payload = {
    cacheKey,
    topic: cleanTopic,
    courseCode,
    studyTips: plan.studyTips,
    suggestedQueries: plan.suggestedQueries,
    videos,
    source,
    cachedAt: new Date(),
  };

  await VideoRecommendation.findOneAndUpdate(
    { cacheKey },
    { $set: payload },
    { upsert: true, new: true }
  ).catch(() => {});

  return payload;
}

module.exports = {
  getRecommendationsForWeakTopic,
};
