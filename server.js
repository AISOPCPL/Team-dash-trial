const express = require('express');
const webpush = require('web-push');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

webpush.setVapidDetails(
  'mailto:eaataisopcpl@gmail.com',
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

// Replace with persistent DB storage (e.g., Firestore / MongoDB / Supabase)
const subscriptionsDB = {};

// Endpoint 1: Save device subscription from the PWA
app.post('/api/subscribe', (req, res) => {
  const { empId, empName, subscription } = req.body;
  const key = (empName || empId || '').toLowerCase().trim();
  if (!key || !subscription) return res.status(400).json({ error: 'Missing data' });

  if (!subscriptionsDB[key]) subscriptionsDB[key] = [];
  // Avoid duplicate endpoints for the same device
  const exists = subscriptionsDB[key].some(s => s.endpoint === subscription.endpoint);
  if (!exists) subscriptionsDB[key].push(subscription);

  res.status(201).json({ success: true });
});

// Endpoint 2: Triggered by Google Apps Script when a task is added
app.post('/api/notify-delegation', async (req, res) => {
  if (req.headers['x-api-secret'] !== process.env.API_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const { employeeName, task, dueDate } = req.body;
  const searchKey = (employeeName || '').toLowerCase().trim();

  // Match full name or first name
  const matchedKeys = Object.keys(subscriptionsDB).filter(
    k => k.includes(searchKey) || searchKey.includes(k.split(' ')[0])
  );

  const payload = JSON.stringify({
    title: `New Delegation Task: ${employeeName}`,
    body: `${task}${dueDate ? ` (Due: ${dueDate})` : ''}`,
    url: '/index.html'
  });

  const sendPromises = [];
  matchedKeys.forEach(key => {
    subscriptionsDB[key].forEach(sub => {
      sendPromises.push(
        webpush.sendNotification(sub, payload).catch(err => {
          console.error('Push failed (token may be expired):', err.statusCode);
        })
      );
    });
  });

  await Promise.all(sendPromises);
  res.json({ sent: sendPromises.length });
});

app.listen(3000, () => console.log('Push server running on port 3000'));