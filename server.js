const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const session = require('express-session');
const bcrypt = require('bcrypt');
const path = require('path');

const app = express();
const db = new sqlite3.Database('./workout_tracker.db');

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
    secret: 'workout_dashboard_secure_key_2026',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 24 * 60 * 60 * 1000 } // 24 Hours
}));

// DATABASE INITIALIZATION & FIXED MIGRATION ENGINE
db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE,
        password TEXT
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS exercises (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        exercise_key TEXT,
        exercise_name TEXT,
        icon TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id),
        UNIQUE(user_id, exercise_key)
    )`);

    // FIXED: Using valid standard query execution to look up table information safely
    db.all("PRAGMA table_info(exercises)", (err, rows) => {
        if (err) {
            console.error("Migration check failed:", err);
            return;
        }
        if (rows) {
            const hasDisplayOrder = rows.some(row => row.name === 'display_order');
            if (!hasDisplayOrder) {
                db.run(`ALTER TABLE exercises ADD COLUMN display_order INTEGER DEFAULT 0`, (alterErr) => {
                    if (alterErr) console.error("Could not add column:", alterErr);
                    else console.log("Database Migration: Successfully appended 'display_order' column to exercises table.");
                });
            }
        }
    });

    db.run(`CREATE TABLE IF NOT EXISTS preferences (
        user_id INTEGER,
        exercise_id TEXT,
        sets INTEGER,
        reps INTEGER,
        PRIMARY KEY(user_id, exercise_id)
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS logs (
        id TEXT PRIMARY KEY,
        user_id INTEGER,
        timestamp TEXT,
        exercise TEXT,
        split_signature TEXT,
        expected_reps_total INTEGER,
        actual_reps_total INTEGER,
        set_breakdown TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id)
    )`);
});

// AUTHENTICATION MIDDLEWARE
function requireAuth(req, res, next) {
    if (req.session && req.session.userId) {
        next();
    } else {
        res.status(401).json({ error: "Unauthorized access snapshot" });
    }
}

// AUTHENTICATION ROUTES
app.post('/api/auth/register', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: "Missing fields" });
    
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        db.run(`INSERT INTO users (username, password) VALUES (?, ?)`, [username, hashedPassword], function(err) {
            if (err) return res.status(400).json({ error: "Username already taken" });
            
            const userId = this.lastID;
            req.session.userId = userId;

            const defaults = [
                ['PushUp', 'Push Up', '💪', 1],
                ['PullUp', 'Pull Up', '🧗', 2],
                ['Squat', 'Squat', '🏋️', 3],
                ['Abs', 'Abs', '🧩', 4]
            ];
            const stmt = db.prepare(`INSERT INTO exercises (user_id, exercise_key, exercise_name, icon, display_order) VALUES (?, ?, ?, ?, ?)`);
            defaults.forEach(d => stmt.run(userId, d[0], d[1], d[2], d[3]));
            stmt.finalize();

            res.json({ success: true });
        });
    } catch (e) { res.status(500).json({ error: "Server error" }); }
});

app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body;
    db.get(`SELECT * FROM users WHERE username = ?`, [username], async (err, user) => {
        if (err || !user) return res.status(400).json({ error: "Invalid credentials" });
        
        const match = await bcrypt.compare(password, user.password);
        if (!match) return res.status(400).json({ error: "Invalid credentials" });
        
        req.session.userId = user.id;
        res.json({ success: true });
    });
});

app.post('/api/auth/logout', (req, res) => {
    req.session.destroy();
    res.json({ success: true });
});

// DYNAMIC EXERCISE ENGINE MANAGEMENT API
app.get('/api/exercises', requireAuth, (req, res) => {
    db.all(`SELECT exercise_key, exercise_name, icon FROM exercises WHERE user_id = ? ORDER BY display_order ASC, id ASC`, [req.session.userId], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/exercises', requireAuth, (req, res) => {
    const { name, icon } = req.body;
    if (!name) return res.status(400).json({ error: "Exercise title name required" });
    
    const key = 'ex_' + Date.now() + Math.random().toString(36).substr(2, 4);
    const cleanIcon = icon || '🏋️';

    db.get(`SELECT MAX(display_order) as maxOrder FROM exercises WHERE user_id = ?`, [req.session.userId], (err, row) => {
        const nextOrder = (row && row.maxOrder !== null && row.maxOrder !== undefined ? row.maxOrder : 0) + 1;
        
        db.run(`INSERT INTO exercises (user_id, exercise_key, exercise_name, icon, display_order) VALUES (?, ?, ?, ?, ?)`,
            [req.session.userId, key, name, cleanIcon, nextOrder], function(insErr) {
                if (insErr) {
                    console.error("SQL Insertion breakdown error details:", insErr);
                    return res.status(400).json({ error: "Exercise already exists or database schema sync processing" });
                }
                res.json({ success: true });
            }
        );
    });
});

app.post('/api/exercises/reorder', requireAuth, (req, res) => {
    const { keysOrderArray } = req.body;
    if (!Array.isArray(keysOrderArray)) return res.status(400).json({ error: "Invalid data format" });

    const stmt = db.prepare(`UPDATE exercises SET display_order = ? WHERE user_id = ? AND exercise_key = ?`);
    keysOrderArray.forEach((key, index) => {
        stmt.run(index + 1, req.session.userId, key);
    });
    stmt.finalize(() => {
        res.json({ success: true });
    });
});

app.put('/api/exercises/:key', requireAuth, (req, res) => {
    const { newName } = req.body;
    const { key } = req.params;
    if (!newName) return res.status(400).json({ error: "New name required" });

    db.get(`SELECT exercise_name FROM exercises WHERE user_id = ? AND exercise_key = ?`, [req.session.userId, key], (err, row) => {
        if (err || !row) return res.status(404).json({ error: "Exercise not found" });
        
        const oldName = row.exercise_name;

        db.run(`UPDATE exercises SET exercise_name = ? WHERE user_id = ? AND exercise_key = ?`, [newName, req.session.userId, key], (updateErr) => {
            if (updateErr) return res.status(500).json({ error: updateErr.message });
            
            db.run(`UPDATE logs SET exercise = ? WHERE user_id = ? AND exercise = ?`, [newName, req.session.userId, oldName], () => {
                res.json({ success: true });
            });
        });
    });
});

app.delete('/api/exercises/:key', requireAuth, (req, res) => {
    const { key } = req.params;

    db.get(`SELECT exercise_name FROM exercises WHERE user_id = ? AND exercise_key = ?`, [req.session.userId, key], (err, row) => {
        if (err || !row) return res.status(404).json({ error: "Exercise not found" });
        
        const exerciseName = row.exercise_name;

        db.run(`DELETE FROM exercises WHERE user_id = ? AND exercise_key = ?`, [req.session.userId, key], (delErr) => {
            if (delErr) return res.status(500).json({ error: delErr.message });
            
            db.run(`DELETE FROM preferences WHERE user_id = ? AND exercise_id = ?`, [req.session.userId, key], () => {
                db.run(`DELETE FROM logs WHERE user_id = ? AND exercise = ?`, [req.session.userId, exerciseName], () => {
                    res.json({ success: true });
                });
            });
        });
    });
});

// CONFIGURATION PREFERENCES ENDPOINTS
app.get('/api/preferences', requireAuth, (req, res) => {
    db.all(`SELECT exercise_id, sets, reps FROM preferences WHERE user_id = ?`, [req.session.userId], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/preferences', requireAuth, (req, res) => {
    const { exerciseId, sets, reps } = req.body;
    db.run(`INSERT INTO preferences (user_id, exercise_id, sets, reps) VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id, exercise_id) DO UPDATE SET sets=excluded.sets, reps=excluded.reps`,
        [req.session.userId, exerciseId, sets, reps], (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true });
        });
});

// DATA LOGGER TRANSACTION ROUTING 
app.get('/api/logs', requireAuth, (req, res) => {
    db.all(`SELECT id, timestamp, exercise, split_signature, expected_reps_total, actual_reps_total, set_breakdown 
            FROM logs WHERE user_id = ? ORDER BY rowid DESC`, [req.session.userId], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        
        const mappedLogs = rows.map(row => ({
            id: row.id,
            timestamp: row.timestamp,
            exercise: row.exercise,
            splitSignature: row.split_signature,
            expectedRepsTotal: row.expected_reps_total,
            actualRepsTotal: row.actual_reps_total,
            setBreakdown: JSON.parse(row.set_breakdown)
        }));
        res.json(mappedLogs);
    });
});

app.post('/api/logs', requireAuth, (req, res) => {
    const { id, timestamp, exercise, splitSignature, expectedRepsTotal, actualRepsTotal, setBreakdown } = req.body;
    db.run(`INSERT INTO logs (id, user_id, timestamp, exercise, split_signature, expected_reps_total, actual_reps_total, set_breakdown) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, req.session.userId, timestamp, exercise, splitSignature, expectedRepsTotal, actualRepsTotal, JSON.stringify(setBreakdown)],
        (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true });
        });
});

app.delete('/api/logs/:id', requireAuth, (req, res) => {
    db.run(`DELETE FROM logs WHERE id = ? AND user_id = ?`, [req.params.id, req.session.userId], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
    });
});

app.delete('/api/logs', requireAuth, (req, res) => {
    db.run(`DELETE FROM logs WHERE user_id = ?`, [req.session.userId], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
    });
});

app.get('/login', (req, res) => res.sendFile(path.join(__dirname, 'public', 'login.html')));
app.get('/register', (req, res) => res.sendFile(path.join(__dirname, 'public', 'register.html')));
app.get('/', (req, res) => {
    if (req.session && req.session.userId) {
        res.sendFile(path.join(__dirname, 'public', 'index.html'));
    } else {
        res.redirect('/login');
    }
});

app.listen(3000, () => console.log('Dynamic Full-Stack Engine spinning active on port 3000...'));