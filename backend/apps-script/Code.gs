/**
 * DARK SHADOWS — Google Apps Script AI backend
 * Deploy as a Web app: Execute as Me; access: Anyone.
 * Store GEMINI_API_KEY in Project Settings > Script properties.
 */

const MODEL = 'gemini-3.8-flash';
const MAX_MESSAGES = 12;
const MAX_TEXT_LENGTH = 4000;

function doGet() {
  return json_({ ok: true, service: 'DARK SHADOWS AI', status: 'ready' });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return json_({ error: 'Empty request.' });
    }

    const data = JSON.parse(e.postData.contents);
    const agentName = clean_(data.agentName, 60) || 'DARK SHADOWS Agent';
    const agentRole = clean_(data.agentRole, 700) || 'A helpful personal AI assistant.';
    const messages = Array.isArray(data.messages) ? data.messages.slice(-MAX_MESSAGES) : [];

    if (!messages.length) return json_({ error: 'Send a message first.' });

    const contents = messages.map(function(m) {
      const role = m.role === 'model' || m.role === 'assistant' ? 'model' : 'user';
      return {
        role: role,
        parts: [{ text: clean_(m.text, MAX_TEXT_LENGTH) }]
      };
    }).filter(function(m) { return m.parts[0].text.length > 0; });

    if (!contents.length || contents[contents.length - 1].role !== 'user') {
      return json_({ error: 'The latest message must be from the user.' });
    }

    const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
    if (!apiKey) return json_({ error: 'AI key is not configured. Add GEMINI_API_KEY in Script properties.' });

    const payload = {
      systemInstruction: {
        parts: [{
          text: 'You are ' + agentName + ', an AI agent inside DARK SHADOWS. Your assigned role: ' + agentRole +
            '. Stay within this role, be helpful, truthful, and concise. Do not claim to perform actions you cannot perform.'
        }]
      },
      contents: contents,
      generationConfig: { temperature: 0.7, maxOutputTokens: 1200 }
    };

    const response = UrlFetchApp.fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent',
      {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-goog-api-key': apiKey },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true
      }
    );

    const status = response.getResponseCode();
    const result = JSON.parse(response.getContentText() || '{}');

    if (status < 200 || status >= 300) {
      const message = result.error && result.error.message ? result.error.message : 'Gemini request failed (' + status + ').';
      return json_({ error: message });
    }

    const reply = (result.candidates && result.candidates[0] &&
      result.candidates[0].content && result.candidates[0].content.parts || [])
      .map(function(p) { return p.text || ''; }).join('').trim();

    if (!reply) return json_({ error: 'The AI returned an empty response. Please try again.' });
    return json_({ reply: reply });
  } catch (err) {
    return json_({ error: 'Request failed: ' + String(err && err.message || err) });
  }
}

function clean_(value, maxLength) {
  return String(value == null ? '' : value).slice(0, maxLength).trim();
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
