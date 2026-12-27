const getApiBaseUrl = () => {
  const isProduction = import.meta.env?.PROD;
  const configured = import.meta.env?.VITE_API_BASE_URL;
  if (isProduction && !configured) {
    throw new Error('App is not configured');
  }
  return (configured || 'http://localhost:3000').replace(/\/+$/, '');
};

export const parseSseEventsFromChunk = (buffer) => {
  const events = [];
  const normalized = buffer.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const remainder = blocks.pop() ?? '';

  for (const block of blocks) {
    if (!block.trim()) continue;
    let eventName = 'message';
    const dataLines = [];

    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length > 0) {
      const rawData = dataLines.join('\n');
      try {
        events.push({ event: eventName, data: JSON.parse(rawData) });
      } catch {
        events.push({ event: eventName, data: { raw: rawData } });
      }
    }
  }

  return { events, remainder };
};

export const streamAiRequest = async ({
  path = '/ai/assist/stream',
  body = {},
  signal,
  onMeta,
  onToken,
  onDone,
  baseUrl,
  token,
}) => {
  const resolvedBase = (baseUrl || getApiBaseUrl()).replace(/\/+$/, '');
  const authToken =
    token !== undefined
      ? token
      : typeof localStorage !== 'undefined'
      ? localStorage.getItem('token')
      : null;

  const response = await fetch(`${resolvedBase}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    let errorMessage = `Request failed (${response.status})`;
    try {
      const errJson = await response.json();
      if (errJson?.error) errorMessage = errJson.error;
      else if (Array.isArray(errJson?.errors) && errJson.errors[0]?.msg) {
        errorMessage = errJson.errors[0].msg;
      }
    } catch {
      // ignore non-json error response
    }
    const err = new Error(errorMessage);
    err.status = response.status;
    throw err;
  }

  if (!response.body) {
    throw new Error('Streaming response body unavailable');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulatedText = '';
  let finalPayload = null;
  let lastMeta = null;

  const handleParsedEvents = (events) => {
    for (const evt of events) {
      if (evt.event === 'meta') {
        lastMeta = evt.data;
        onMeta?.(evt.data);
      } else if (evt.event === 'token') {
        const delta = evt.data?.delta || '';
        if (delta) {
          accumulatedText += delta;
          onToken?.(delta, accumulatedText);
        }
      } else if (evt.event === 'done') {
        finalPayload = evt.data;
        onDone?.(evt.data);
      } else if (evt.event === 'error') {
        throw new Error(evt.data?.error || 'Streaming failed');
      }
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { events, remainder } = parseSseEventsFromChunk(buffer);
    buffer = remainder;
    handleParsedEvents(events);
  }

  if (buffer.trim()) {
    const { events } = parseSseEventsFromChunk(`${buffer}\n\n`);
    handleParsedEvents(events);
  }

  return (
    finalPayload || {
      text: accumulatedText,
      source: lastMeta?.source || 'gemini',
      model: lastMeta?.model || 'auto',
      usedContextFiles: lastMeta?.usedContextFiles || [],
    }
  );
};

export default {
  parseSseEventsFromChunk,
  streamAiRequest,
};
