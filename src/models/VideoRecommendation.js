const mongoose = require('mongoose');

const videoItemSchema = new mongoose.Schema(
  {
    videoId: { type: String, default: '' },
    title: { type: String, required: true },
    channelTitle: { type: String, default: 'YouTube' },
    description: { type: String, default: '' },
    thumbnailUrl: { type: String, default: '' },
    url: { type: String, required: true },
    embedUrl: { type: String, default: '' },
    query: { type: String, default: '' },
    isSearchFallback: { type: Boolean, default: false },
  },
  { _id: false }
);

const videoRecommendationSchema = new mongoose.Schema({
  cacheKey: {
    type: String,
    required: true,
    unique: true,
    index: true,
  },
  topic: {
    type: String,
    required: true,
  },
  courseCode: {
    type: String,
    default: '',
  },
  studyTips: {
    type: [String],
    default: [],
  },
  suggestedQueries: {
    type: [String],
    default: [],
  },
  videos: {
    type: [videoItemSchema],
    default: [],
  },
  source: {
    type: String,
    enum: ['youtube_api', 'smart_search_fallback'],
    default: 'smart_search_fallback',
  },
  cachedAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('VideoRecommendation', videoRecommendationSchema);
