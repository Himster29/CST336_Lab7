import express from 'express';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import session from 'express-session';

const app = express();

//  SESSIONS 
app.use(session({
  secret: 'cst336-super-secret',
  resave: false,
  saveUninitialized: false
}));

// make auth info available to all EJS views
app.use((req, res, next) => {
  res.locals.isAuthenticated = !!req.session.authenticated;
  res.locals.username = req.session.username || "";
  next();
});

// middleware to protect admin pages
function requireLogin(req, res, next) {
  if (req.session && req.session.authenticated) {
    return next();
  }
  res.redirect('/login');
}

//  BASIC SETUP 
app.set('view engine', 'ejs');
app.use(express.static('public'));
app.use(express.urlencoded({ extended: true }));

const pool = mysql.createPool({
  host: "d6q8diwwdmy5c9k9.cbetxkdyhwsb.us-east-1.rds.amazonaws.com",
  user: "rbrflvfdduhi7w2y",
  password: "gr0z4bisy6h6b5p7",
  database: "n06xtbo36rb1bwoo",
  connectionLimit: 10,
  waitForConnections: true
});

//  PUBLIC ROUTES 
app.get('/', async (req, res) => {
  const authorsSql = `
    SELECT authorId, firstName, lastName
    FROM authors
    ORDER BY lastName`;
  const [authorRow] = await pool.query(authorsSql);

  const categoriesSql = `
    SELECT DISTINCT category
    FROM quotes
    ORDER BY category`;
  const [categoryRow] = await pool.query(categoriesSql);

  res.render('home.ejs', { authorRow, categoryRow });
});

app.get('/searchByAuthor', async (req, res) => {
  const authorId = req.query.authorId;
  const sql = `
    SELECT authorId, firstName, lastName, quote
    FROM authors
    NATURAL JOIN quotes
    WHERE authorId = ?`;
  const [rows] = await pool.query(sql, [authorId]);
  res.render('results.ejs', { rows });
});

app.get('/searchByKeyword', async (req, res) => {
  const keyword = (req.query.keyword || '').trim();

  if (keyword.length < 3) {
    const [authorRow] = await pool.query(`
      SELECT authorId, firstName, lastName
      FROM authors
      ORDER BY lastName`);

    const [categoryRow] = await pool.query(`
      SELECT DISTINCT category
      FROM quotes
      ORDER BY category`);

    const error = "Keyword must be at least 3 characters long.";
    return res.render('home.ejs', { authorRow, categoryRow, error });
  }

  const sql = `
    SELECT authorId, firstName, lastName, quote, category
    FROM authors
    NATURAL JOIN quotes
    WHERE quote LIKE ?`;
  const sqlParams = [`%${keyword}%`];
  const [rows] = await pool.query(sql, sqlParams);

  res.render('results.ejs', { rows });
});

app.get('/searchByCategory', async (req, res) => {
  const category = req.query.category;

  const sql = `
    SELECT authorId, firstName, lastName, quote, category
    FROM authors
    NATURAL JOIN quotes
    WHERE category = ?`;
  const [rows] = await pool.query(sql, [category]);

  res.render('results.ejs', { rows });
});

// local API
app.get('/api/authors/:authorId', async (req, res) => {
  const authorID = req.params.authorId;
  const sql = `
    SELECT *
    FROM authors
    WHERE authorId = ?`;
  const [rows] = await pool.query(sql, [authorID]);
  res.send(rows);
});

//  ADMIN: ADD QUOTE 
app.get('/addQuote', requireLogin, async (req, res) => {
  const [authors] = await pool.query(`
    SELECT authorId, firstName, lastName
    FROM authors
    ORDER BY lastName`);

  const [categories] = await pool.query(`
    SELECT DISTINCT category
    FROM quotes
    ORDER BY category`);

  res.render('addQuote.ejs', { authors, categories });
});

app.post('/addQuote', requireLogin, async (req, res) => {
  const { quote, authorId, category } = req.body;

  const sql = `
    INSERT INTO quotes (quote, authorId, category)
    VALUES (?, ?, ?)`;
  const params = [quote, authorId, category];

  await pool.query(sql, params);

  const [authors] = await pool.query(`
    SELECT authorId, firstName, lastName
    FROM authors
    ORDER BY lastName`);

  const [categories] = await pool.query(`
    SELECT DISTINCT category
    FROM quotes
    ORDER BY category`);

  res.render('addQuote.ejs', { authors, categories });
});

//  ADMIN: ADD AUTHOR 
app.get('/addAuthor', requireLogin, (req, res) => {
  res.render('addAuthor.ejs');
});

app.post('/addAuthor', requireLogin, async (req, res) => {
  const {
    fn: firstName,
    ln: lastName,
    dob,
    dod,
    sex,
    profession,
    country,
    portraitURL,
    biography
  } = req.body;

  const sql = `
    INSERT INTO authors
      (firstName, lastName, dob, dod, sex, profession, country, portrait, biography)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;

  const sqlParams = [
    firstName,
    lastName,
    dob,
    dod,
    sex,
    profession,
    country,
    portraitURL,
    biography
  ];

  await pool.query(sql, sqlParams);
  res.render('addAuthor.ejs');
});

//  SEARCH BY LIKES (public/search page) 
app.get('/searchByLikes', async (req, res) => {
  let minLikes = parseInt(req.query.minLikes);
  let maxLikes = parseInt(req.query.maxLikes);

  if (isNaN(minLikes)) minLikes = 0;
  if (isNaN(maxLikes)) maxLikes = 999999;

  const sql = `
    SELECT authorId, firstName, lastName, quote, category, likes
    FROM authors
    NATURAL JOIN quotes
    WHERE likes BETWEEN ? AND ?
    ORDER BY likes`;

  const [rows] = await pool.query(sql, [minLikes, maxLikes]);
  res.render('results.ejs', { rows });
});

//  ADMIN: AUTHORS LIST / UPDATE / DELETE 
app.get('/authors', requireLogin, async (req, res) => {
  const sql = `
    SELECT authorId, firstName, lastName, dob, dod, sex, profession, country, portrait, biography
    FROM authors
    ORDER BY lastName`;
  const [rows] = await pool.query(sql);
  res.render('authors.ejs', { rows });
});

app.get('/updateAuthor', requireLogin, async (req, res) => {
  const authorID = req.query.authorId;
  const sql = `
    SELECT 
      authorId,
      firstName,
      lastName,
      sex,
      profession,
      country,
      portrait,
      biography,
      DATE_FORMAT(dob, '%Y-%m-%d') AS dob,
      DATE_FORMAT(dod, '%Y-%m-%d') AS dod
    FROM authors
    WHERE authorId = ?`;

  const [rows] = await pool.query(sql, [authorID]);
  res.render('updateAuthor.ejs', { author: rows[0] });
});

app.post('/updateAuthor', requireLogin, async (req, res) => {
  const {
    authorId,
    firstName,
    lastName,
    dob,
    dod,
    sex,
    profession,
    country,
    portrait,
    biography
  } = req.body;

  const sql = `
    UPDATE authors
    SET firstName = ?, lastName = ?, dob = ?, dod = ?, sex = ?, profession = ?, country = ?, portrait = ?, biography = ?
    WHERE authorId = ?`;

  const sqlParams = [firstName, lastName, dob, dod, sex, profession, country, portrait, biography, authorId];

  await pool.query(sql, sqlParams);
  res.redirect('/authors');
});

app.get('/deleteAuthor', requireLogin, async (req, res) => {
  const authorId = req.query.authorId;

  await pool.query('DELETE FROM quotes WHERE authorId = ?', [authorId]);
  await pool.query('DELETE FROM authors WHERE authorId = ?', [authorId]);

  res.redirect('/authors');
});

//  ADMIN: QUOTES LIST / UPDATE / DELETE 
app.get('/quotes', requireLogin, async (req, res) => {
  const sql = `
    SELECT quoteId, quote, firstName, lastName
    FROM quotes
    NATURAL JOIN authors
    ORDER BY quoteId`;
  const [rows] = await pool.query(sql);
  res.render('quotes.ejs', { rows });
});

app.get('/updateQuote', requireLogin, async (req, res) => {
  const quoteID = req.query.quoteId;

  const [quoteRows] = await pool.query(
    `SELECT * FROM quotes WHERE quoteId = ?`,
    [quoteID]
  );
  const quote = quoteRows[0];

  const [authors] = await pool.query(`
    SELECT authorId, firstName, lastName
    FROM authors
    ORDER BY lastName
  `);

  const [categories] = await pool.query(`
    SELECT DISTINCT category
    FROM quotes
    ORDER BY category
  `);

  res.render('updateQuote.ejs', { quote, authors, categories });
});


app.post('/updateQuote', requireLogin, async (req, res) => {
  const { quoteId, quote, authorId, category, likes } = req.body;

  const sql = `
    UPDATE quotes
    SET quote = ?, authorId = ?, category = ?, likes = ?
    WHERE quoteId = ?`;

  const sqlParams = [quote, authorId, category, likes, quoteId];

  await pool.query(sql, sqlParams);
  res.redirect('/quotes');
});

app.get('/deleteQuote', requireLogin, async (req, res) => {
  const quoteId = req.query.quoteId;
  await pool.query('DELETE FROM quotes WHERE quoteId = ?', [quoteId]);
  res.redirect('/quotes');
});

//  LOGIN / LOGOUT 
app.get('/login', (req, res) => {
  res.render('login.ejs', { error: '' });
});

app.post('/login', async (req, res) => {
  const { username, password } = req.body;

  const sql = `SELECT * FROM users WHERE username = ?`;
  const [rows] = await pool.query(sql, [username]);

  if (rows.length === 0) {
    return res.render('login.ejs', { error: 'Invalid username or password.' });
  }

  const user = rows[0];
  const match = await bcrypt.compare(password, user.password);

  if (!match) {
    return res.render('login.ejs', { error: 'Invalid username or password.' });
  }

  // success
  req.session.authenticated = true;
  req.session.username = user.username;
  req.session.userId = user.userid;

  res.redirect('/authors'); 
});

app.get('/logout', (req, res) => {
  req.session.destroy(err => {
    if (err) {
      console.error(err);
    }
    res.redirect('/login');
  });
});

//  DB TEST 
app.get("/dbTest", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT CURDATE()");
    res.send(rows);
  } catch (err) {
    console.error("Database error:", err);
    res.status(500).send("Database error!");
  }
});

app.listen(3000, () => {
  console.log("Express server running");
});
