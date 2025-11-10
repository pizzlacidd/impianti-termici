
// server.js
const express = require('express');
const bodyParser = require('body-parser');
const path = require('path');

const usePg = !!process.env.DATABASE_URL;
let db;
let runQuery;

if (usePg) {
  // PostgreSQL client
  const { Client } = require('pg');
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  client.connect().then(() => console.log('Connected to PostgreSQL')).catch(err => { console.error('PG connect error', err); process.exit(1); });
  db = client;
  runQuery = async (text, params=[]) => {
    const res = await client.query(text, params);
    return res;
  };
} else {
  // SQLite fallback
  const sqlite3 = require('sqlite3').verbose();
  const DB_FILE = path.join(__dirname, 'thermo.db');
  const sqlite = new sqlite3.Database(DB_FILE);
  db = sqlite;
  runQuery = (sql, params=[]) => new Promise((resolve, reject) => {
    if (sql.trim().toUpperCase().startsWith('SELECT')) {
      sqlite.all(sql, params, (err, rows) => err ? reject(err) : resolve({ rows }));
    } else {
      sqlite.run(sql, params, function(err) { err ? reject(err) : resolve({ lastID: this.lastID, changes: this.changes }); });
    }
  });
}

const app = express();
const PORT = process.env.PORT || 4000;
app.use(bodyParser.json());

// Init tables (works for both PG and SQLite)
async function init() {
  if (usePg) {
    await runQuery(`
      CREATE TABLE IF NOT EXISTS plants (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        location TEXT,
        owner TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await runQuery(`
      CREATE TABLE IF NOT EXISTS sensors (
        id SERIAL PRIMARY KEY,
        plant_id INTEGER REFERENCES plants(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        model TEXT,
        uid TEXT,
        installed_at TIMESTAMP
      );
    `);
    await runQuery(`
      CREATE TABLE IF NOT EXISTS measurements (
        id SERIAL PRIMARY KEY,
        sensor_id INTEGER REFERENCES sensors(id) ON DELETE CASCADE,
        value DOUBLE PRECISION NOT NULL,
        unit TEXT,
        measured_at TIMESTAMP NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
  } else {
    await runQuery(`CREATE TABLE IF NOT EXISTS plants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      location TEXT,
      owner TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );`);
    await runQuery(`CREATE TABLE IF NOT EXISTS sensors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plant_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      model TEXT,
      uid TEXT,
      installed_at DATETIME,
      FOREIGN KEY (plant_id) REFERENCES plants(id) ON DELETE CASCADE
    );`);
    await runQuery(`CREATE TABLE IF NOT EXISTS measurements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sensor_id INTEGER NOT NULL,
      value REAL NOT NULL,
      unit TEXT,
      measured_at DATETIME NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sensor_id) REFERENCES sensors(id) ON DELETE CASCADE
    );`);
  }
}

function toJsonRows(pgRes) {
  if (!usePg) return pgRes.rows;
  return pgRes.rows;
}

// Helper for single row
async function getRow(sql, params=[]) {
  const r = await runQuery(sql, params);
  if (usePg) return r.rows[0] || null;
  return (r.rows && r.rows[0]) || null;
}

app.get('/api/health', (req,res) => res.json({ ok: true, time: new Date().toISOString() }));

app.get('/api/plants', async (req, res) => {
  try {
    const r = await runQuery('SELECT * FROM plants ORDER BY id DESC');
    res.json(toJsonRows(r));
  } catch(e){ res.status(500).json({ error: e.message }); }
});

app.get('/api/plants/:id', async (req, res) => {
  try {
    const plant = await getRow('SELECT * FROM plants WHERE id = $1', [req.params.id].map(p=>p));
    if(!plant) return res.status(404).json({ error: 'Impianto non trovato' });
    const sensors = await runQuery('SELECT * FROM sensors WHERE plant_id = $1', [req.params.id]);
    res.json({ ...plant, sensors: toJsonRows(sensors) });
  } catch(e){ res.status(500).json({ error: e.message }); }
});

app.post('/api/plants', async (req, res) => {
  try {
    const { name, location, owner } = req.body;
    if(!name) return res.status(400).json({ error: 'Nome richiesto' });
    if (usePg) {
      const r = await runQuery('INSERT INTO plants (name, location, owner) VALUES ($1,$2,$3) RETURNING *', [name, location || null, owner || null]);
      res.status(201).json(r.rows[0]);
    } else {
      const r = await runQuery('INSERT INTO plants (name, location, owner) VALUES (?,?,?)', [name, location || null, owner || null]);
      const plant = await getRow('SELECT * FROM plants WHERE id = ?', [r.lastID]);
      res.status(201).json(plant);
    }
  } catch(e){ res.status(500).json({ error: e.message }); }
});

app.put('/api/plants/:id', async (req, res) => {
  try {
    const { name, location, owner } = req.body;
    if (usePg) {
      await runQuery('UPDATE plants SET name = COALESCE($1,name), location = COALESCE($2,location), owner = COALESCE($3,owner) WHERE id = $4', [name, location, owner, req.params.id]);
      const plant = await getRow('SELECT * FROM plants WHERE id = $1', [req.params.id]);
      res.json(plant);
    } else {
      await runQuery('UPDATE plants SET name = COALESCE(?, name), location = COALESCE(?, location), owner = COALESCE(?, owner) WHERE id = ?', [name, location, owner, req.params.id]);
      const plant = await getRow('SELECT * FROM plants WHERE id = ?', [req.params.id]);
      res.json(plant);
    }
  } catch(e){ res.status(500).json({ error: e.message }); }
});

app.delete('/api/plants/:id', async (req, res) => {
  try {
    if (usePg) {
      await runQuery('DELETE FROM plants WHERE id = $1', [req.params.id]);
    } else {
      await runQuery('DELETE FROM plants WHERE id = ?', [req.params.id]);
    }
    res.status(204).end();
  } catch(e){ res.status(500).json({ error: e.message }); }
});

// sensors
app.post('/api/plants/:plantId/sensors', async (req, res) => {
  try {
    const { type, model, uid } = req.body;
    if(!type) return res.status(400).json({ error: 'type richiesto' });
    if (usePg) {
      const r = await runQuery('INSERT INTO sensors (plant_id, type, model, uid) VALUES ($1,$2,$3,$4) RETURNING *', [req.params.plantId, type, model || null, uid || null]);
      res.status(201).json(r.rows[0]);
    } else {
      const r = await runQuery('INSERT INTO sensors (plant_id, type, model, uid) VALUES (?,?,?,?)', [req.params.plantId, type, model || null, uid || null]);
      const s = await getRow('SELECT * FROM sensors WHERE id = ?', [r.lastID]);
      res.status(201).json(s);
    }
  } catch(e){ res.status(500).json({ error: e.message }); }
});

app.get('/api/plants/:plantId/sensors', async (req, res) => {
  try {
    const r = await runQuery('SELECT * FROM sensors WHERE plant_id = $1', [req.params.plantId]);
    res.json(toJsonRows(r));
  } catch(e){ res.status(500).json({ error: e.message }); }
});

// measurements
app.post('/api/sensors/:sensorId/measurements', async (req, res) => {
  try {
    const { value, unit, measured_at } = req.body;
    if(value === undefined) return res.status(400).json({ error: 'value richiesto' });
    const measuredAt = measured_at || new Date().toISOString();
    if (usePg) {
      const r = await runQuery('INSERT INTO measurements (sensor_id, value, unit, measured_at) VALUES ($1,$2,$3,$4) RETURNING *', [req.params.sensorId, value, unit || null, measuredAt]);
      res.status(201).json(r.rows[0]);
    } else {
      const r = await runQuery('INSERT INTO measurements (sensor_id, value, unit, measured_at) VALUES (?,?,?,?)', [req.params.sensorId, value, unit || null, measuredAt]);
      const m = await getRow('SELECT * FROM measurements WHERE id = ?', [r.lastID]);
      res.status(201).json(m);
    }
  } catch(e){ res.status(500).json({ error: e.message }); }
});

app.get('/api/sensors/:sensorId/measurements', async (req, res) => {
  try {
    const { from, to, limit } = req.query;
    let sql = 'SELECT * FROM measurements WHERE sensor_id = $1';
    const params = [req.params.sensorId];
    if(!usePg) {
      sql = 'SELECT * FROM measurements WHERE sensor_id = ?';
    }
    if(from){ sql += (usePg ? ' AND measured_at >= $2' : ' AND measured_at >= ?'); params.push(from); }
    if(to){ sql += (usePg ? ' AND measured_at <= $3' : ' AND measured_at <= ?'); params.push(to); }
    sql += ' ORDER BY measured_at DESC';
    if(limit) {
      if(usePg) sql += ' LIMIT ' + parseInt(limit,10);
      else sql += ' LIMIT ' + parseInt(limit,10);
    }
    const r = await runQuery(sql, params);
    res.json(toJsonRows(r));
  } catch(e){ res.status(500).json({ error: e.message }); }
});

app.get('/api/plants/:plantId/measurements/latest', async (req, res) => {
  try {
    const sensors = await runQuery('SELECT id, type FROM sensors WHERE plant_id = $1', [req.params.plantId]);
    const srows = toJsonRows(sensors);
    const results = [];
    for(const s of srows) {
      const m = await runQuery('SELECT * FROM measurements WHERE sensor_id = $1 ORDER BY measured_at DESC LIMIT 1', [s.id]);
      results.push({ sensor: s, latest: toJsonRows(m)[0] || null });
    }
    res.json(results);
  } catch(e){ res.status(500).json({ error: e.message }); }
});

// Serve frontend (if built)
app.use(express.static(path.join(__dirname, '..', 'frontend', 'dist')));
app.get('*', (req,res) => {
  res.sendFile(path.join(__dirname, '..', 'frontend', 'dist', 'index.html'));
});

init().then(() => {
  app.listen(PORT, () => console.log('Server listening on', PORT));
}).catch(err => { console.error('Init error', err); process.exit(1); });
