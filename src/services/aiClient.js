const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data');
const { extractTextLocally } = require('./textExtractor');
const localAI = require('./aiService');

function getExternalClient() {
  const url = (process.env.AI_SERVICE_URL || '').trim();
  if (!url) return null;
  return axios.create({ baseURL: url, timeout: 45000 });
}

/**
 * Extract plain text from an uploaded PDF, PPTX, DOCX, or TXT file.
 * Uses built-in Express/Node extractor by default, or optional external AI_SERVICE_URL.
 */
async function extractTextFromFile(filePath, originalName) {
  const client = getExternalClient();
  if (client) {
    try {
      const form = new FormData();
      form.append('file', fs.createReadStream(filePath), originalName);
      const response = await client.post('/extract', form, { headers: form.getHeaders() });
      return response.data;
    } catch (err) {
      console.warn('External AI extractor unreachable, using built-in Node extractor:', err.message);
    }
  }

  const text = await extractTextLocally(filePath, originalName);
  return { filename: originalName, text, char_count: text.length };
}

/**
 * Summarize lecture text and verify grounding.
 */
async function generateSummary({ title, text }) {
  const client = getExternalClient();
  if (client) {
    try {
      const response = await client.post('/summarize', { title, text });
      return response.data;
    } catch (err) {
      console.warn('External AI service unreachable, using built-in Express AIService:', err.message);
    }
  }
  return localAI.summarize({ title, text });
}

/**
 * Explain a selected passage with a concrete example.
 */
async function generateExplanation({ selectedText, contextText, simplificationLevel = 1 }) {
  const client = getExternalClient();
  if (client) {
    try {
      const response = await client.post('/explain', {
        selected_text: selectedText,
        context_text: contextText,
        simplification_level: simplificationLevel,
      });
      return response.data;
    } catch (err) {
      console.warn('External AI service unreachable, using built-in Express AIService:', err.message);
    }
  }
  return localAI.explain({ selectedText, contextText, simplificationLevel });
}

/**
 * Generate quiz or exam questions grounded in lecture text.
 */
async function generateQuestions({ title, text, count = 8, includeShort = false, seedOffset = 0 }) {
  const client = getExternalClient();
  if (client) {
    try {
      const response = await client.post('/generate-questions', {
        title,
        text,
        count,
        include_short: includeShort,
        seed_offset: seedOffset,
      });
      return response.data;
    } catch (err) {
      console.warn('External AI service unreachable, using built-in Express AIService:', err.message);
    }
  }
  return localAI.generateQuestions({ title, text, count, includeShort, seedOffset });
}

/**
 * Grade a short-answer question against the reference answer.
 */
async function gradeShortAnswer({ questionText, correctAnswer, studentAnswer }) {
  const client = getExternalClient();
  if (client) {
    try {
      const response = await client.post('/grade-short-answer', {
        question_text: questionText,
        correct_answer: correctAnswer,
        student_answer: studentAnswer,
      });
      return response.data;
    } catch (err) {
      console.warn('External AI service unreachable, using built-in Express AIService:', err.message);
    }
  }
  return localAI.gradeShortAnswer({ questionText, correctAnswer, studentAnswer });
}

/**
 * Grounded lecture chat Q&A.
 */
async function chatWithLecture({ title, text, question, history = [] }) {
  return localAI.lectureChat({ title, text, question, history });
}

/**
 * Generate AI search queries and study tips for weak-topic video recommendations.
 */
async function planVideoRecommendations({ topic, courseCode = '', courseName = '', contextText = '' }) {
  return localAI.generateVideoSearchPlan({ topic, courseCode, courseName, contextText });
}

module.exports = {
  extractTextFromFile,
  generateSummary,
  generateExplanation,
  generateQuestions,
  gradeShortAnswer,
  chatWithLecture,
  planVideoRecommendations,
};
