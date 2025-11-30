/**
 * Test script to debug HoneyHive batch API errors
 * Run with: npx tsx scripts/test-honeyhive-batch.ts
 */

import 'dotenv/config';

const apiKey = process.env.HONEYHIVE_API_KEY;
const project = process.env.HONEYHIVE_PROJECT;

if (!apiKey || !project) {
  console.error('Missing HONEYHIVE_API_KEY or HONEYHIVE_PROJECT');
  process.exit(1);
}

async function testBatchAPI() {
  console.log('Testing HoneyHive Batch API...');
  console.log('Project:', project);
  console.log('API Key:', apiKey?.substring(0, 10) + '...');

  // First, create a session
  console.log('\n1. Creating session...');
  const sessionResponse = await fetch(
    'https://api.honeyhive.ai/session/start',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        session: {
          project: project,
          sessionName: 'test-batch-debug',
          source: 'development',
          inputs: { test: true },
          startTime: Date.now(),
        },
      }),
    }
  );

  if (!sessionResponse.ok) {
    const body = await sessionResponse.text();
    console.error('Session creation failed:', sessionResponse.status, body);
    process.exit(1);
  }

  const sessionData = await sessionResponse.json();
  console.log('Session response:', JSON.stringify(sessionData, null, 2));
  const sessionId =
    sessionData.sessionId || sessionData.session_id || sessionData.id;
  console.log('Session ID:', sessionId);

  // Generate a proper UUID
  function generateUUID(): string {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  // Test 1: Minimal event with UUID event_id
  console.log('\n2. Testing minimal event with UUID...');
  const minimalEvent = {
    project: project,
    source: 'development',
    event_name: 'test-event',
    event_type: 'model',
    event_id: generateUUID(),
    session_id: sessionId,
    parent_id: sessionId,
    config: {},
    inputs: { test: 'input' },
    start_time: Date.now() - 1000,
    end_time: Date.now(),
    duration: 1000,
  };

  console.log('Minimal event payload:', JSON.stringify(minimalEvent, null, 2));

  const minimalResponse = await fetch('https://api.honeyhive.ai/events/batch', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ events: [minimalEvent] }),
  });

  const minimalBody = await minimalResponse.text();
  console.log('Minimal event response:', minimalResponse.status, minimalBody);

  if (!minimalResponse.ok) {
    console.log('\n3. Trying with parent_id = session_id...');
    const withParentEvent = {
      ...minimalEvent,
      event_id: `test-parent-${Date.now()}`,
      parent_id: sessionId,
    };

    const withParentResponse = await fetch(
      'https://api.honeyhive.ai/events/batch',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ events: [withParentEvent] }),
      }
    );

    const withParentBody = await withParentResponse.text();
    console.log(
      'With parent_id response:',
      withParentResponse.status,
      withParentBody
    );
  }

  // Test 2: Event with outputs
  console.log('\n4. Testing event with outputs...');
  const withOutputsEvent = {
    ...minimalEvent,
    event_id: generateUUID(),
    parent_id: sessionId,
    outputs: { response: 'test output' },
  };
  console.log(
    'With outputs payload:',
    JSON.stringify(withOutputsEvent, null, 2)
  );

  const withOutputsResponse = await fetch(
    'https://api.honeyhive.ai/events/batch',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ events: [withOutputsEvent] }),
    }
  );

  const withOutputsBody = await withOutputsResponse.text();
  console.log(
    'With outputs response:',
    withOutputsResponse.status,
    withOutputsBody
  );

  // Test 3: Event matching what our exporter sends
  console.log('\n5. Testing event matching exporter format...');
  const exporterEvent = {
    project: project,
    source: 'preview',
    event_name: 'response',
    event_type: 'model',
    event_id: `span_${Date.now()}`,
    session_id: sessionId,
    parent_id: sessionId,
    config: {},
    inputs: { input: [{ role: 'user', content: 'test' }] },
    outputs: { response: { text: 'test response' } },
    start_time: Date.now() - 2000,
    end_time: Date.now(),
    duration: 2000,
    metadata: {
      trace_id: `trace_${Date.now()}`,
      span_type: 'response',
    },
  };

  console.log('Exporter-style event:', JSON.stringify(exporterEvent, null, 2));

  const exporterResponse = await fetch(
    'https://api.honeyhive.ai/events/batch',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ events: [exporterEvent] }),
    }
  );

  const exporterBody = await exporterResponse.text();
  console.log(
    'Exporter-style response:',
    exporterResponse.status,
    exporterBody
  );

  // Test 4: Try the /events endpoint instead of /events/batch
  console.log('\n6. Testing single event endpoint (/events)...');
  const singleEventResponse = await fetch('https://api.honeyhive.ai/events', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      event: {
        ...minimalEvent,
        event_id: `single-${Date.now()}`,
        parent_id: sessionId,
      },
    }),
  });

  const singleEventBody = await singleEventResponse.text();
  console.log(
    'Single event response:',
    singleEventResponse.status,
    singleEventBody
  );

  console.log('\n=== Test complete ===');
}

testBatchAPI().catch(console.error);
