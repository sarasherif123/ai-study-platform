const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const mammoth = require('mammoth');
const pdfParse = require('pdf-parse');

/**
 * Extract readable plain text from PDF, PPTX, DOCX, or TXT files directly in Node.js.
 */
async function extractTextLocally(filePath, originalName) {
  const ext = path.extname(originalName || filePath || '').toLowerCase();
  const buffer = await fs.promises.readFile(filePath);

  if (ext === '.txt') {
    return buffer.toString('utf-8').trim();
  }

  if (ext === '.pdf') {
    const parsed = await pdfParse(buffer);
    return (parsed.text || '').trim();
  }

  if (ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer });
    return (result.value || '').trim();
  }

  if (ext === '.pptx') {
    const zip = await JSZip.loadAsync(buffer);
    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const numA = parseInt(a.match(/\d+/)?.[0] || '0', 10);
        const numB = parseInt(b.match(/\d+/)?.[0] || '0', 10);
        return numA - numB;
      });

    const slides = [];
    for (let i = 0; i < slideFiles.length; i += 1) {
      const xml = await zip.files[slideFiles[i]].async('string');
      const matches = [...xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)];
      const text = matches
        .map((m) => m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim())
        .filter(Boolean)
        .join(' ');
      if (text) {
        slides.push(`Slide ${i + 1}:\n${text}`);
      }
    }
    return slides.join('\n\n').trim();
  }

  throw new Error(`Unsupported file extension: ${ext}`);
}

module.exports = { extractTextLocally };
