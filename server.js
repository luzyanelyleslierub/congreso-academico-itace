require("dotenv").config();
const express = require("express");
const session = require("express-session");
const MySQLStore = require("express-mysql-session")(session);
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const morgan = require("morgan");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const uploadDir = path.resolve(process.env.UPLOAD_DIR || "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const pool = mysql.createPool({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "congreso_itace",
  waitForConnections: true,
  connectionLimit: 10,
  charset: "utf8mb4"
});

const sessionStore = new MySQLStore({}, pool);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(morgan("dev"));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  name: "itace.sid",
  secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
  resave: false,
  saveUninitialized: false,
  store: sessionStore,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 8 * 60 * 60 * 1000
  }
}));
app.use(express.static(path.join(__dirname, "public")));

const roles = ["administrador", "coordinador", "participante", "visitante"];
const modalities = [
  "CONFERENCIA MAGISTRAL", "PONENCIA", "TALLER", "PANEL DE EXPERTOS",
  "MESA DE DIALOGO", "SIMPOSIO", "CONVERSATORIO", "PRESENTACION DE PROYECTOS",
  "FOTO ACADEMICO", "CONFERENCIA DE CLAUSURA", "CONFERENCIA DE INAUGURACION"
];

function auth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: "Inicia sesión para continuar." });
  next();
}
function allow(...allowed) {
  return (req, res, next) => {
    if (!req.session.user) return res.status(401).json({ error: "Inicia sesión." });
    if (!allowed.includes(req.session.user.role)) return res.status(403).json({ error: "Tu perfil no tiene permiso para esta acción." });
    next();
  };
}
function cleanUser(u) {
  return { id: u.id, name: u.name, email: u.email, role: u.role };
}

app.get("/api/health", async (_req, res) => {
  try { await pool.query("SELECT 1"); res.json({ ok: true, database: "connected" }); }
  catch { res.status(503).json({ ok: false, database: "disconnected" }); }
});

app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password || password.length < 10)
      return res.status(400).json({ error: "Completa nombre, correo y contraseña de al menos 10 caracteres." });
    const [exists] = await pool.query("SELECT id FROM users WHERE email=?", [String(email).toLowerCase().trim()]);
    if (exists.length) return res.status(409).json({ error: "Ese correo ya está registrado." });
    const hash = await bcrypt.hash(password, 12);
    const [result] = await pool.query(
      "INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'participante')",
      [name.trim(), String(email).toLowerCase().trim(), hash]
    );
    req.session.user = { id: result.insertId, name: name.trim(), email: String(email).toLowerCase().trim(), role: "participante" };
    res.status(201).json({ user: req.session.user });
  } catch (e) { console.error(e); res.status(500).json({ error: "No fue posible crear la cuenta." }); }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").toLowerCase().trim();
    const [rows] = await pool.query("SELECT * FROM users WHERE email=? AND active=1", [email]);
    if (!rows.length || !(await bcrypt.compare(String(req.body.password || ""), rows[0].password_hash)))
      return res.status(401).json({ error: "Correo o contraseña incorrectos." });
    if (req.body.role && req.body.role !== rows[0].role)
      return res.status(403).json({ error: "El perfil seleccionado no corresponde a esta cuenta." });
    req.session.regenerate(err => {
      if (err) return res.status(500).json({ error: "No se pudo iniciar sesión." });
      req.session.user = cleanUser(rows[0]);
      req.session.save(() => res.json({ user: req.session.user }));
    });
  } catch (e) { console.error(e); res.status(500).json({ error: "Error al iniciar sesión." }); }
});
app.get("/api/auth/me", (req, res) => res.json({ user: req.session.user || null }));
app.post("/api/auth/logout", auth, (req, res) => req.session.destroy(() => {
  res.clearCookie("itace.sid"); res.json({ ok: true });
}));

app.get("/api/events", async (req, res) => {
  try {
    const adminView = req.session.user && ["administrador", "coordinador"].includes(req.session.user.role);
    const [rows] = await pool.query(
      `SELECT e.*, (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id) AS enrolled
       FROM events e ${adminView ? "" : "WHERE e.status='publicado'"} ORDER BY e.event_date, e.start_time`
    );
    res.json({ events: rows, modalities });
  } catch (e) { console.error(e); res.status(500).json({ error: "No se pudieron cargar los eventos." }); }
});

app.post("/api/events", allow("administrador"), async (req, res) => {
  try {
    const { title, modality, description, speaker, event_date, start_time, end_time, venue, capacity, status } = req.body;
    if (!title || !modalities.includes(modality)) return res.status(400).json({ error: "Título y modalidad válida son obligatorios." });
    const [r] = await pool.query(
      `INSERT INTO events(title,modality,description,speaker,event_date,start_time,end_time,venue,capacity,status,created_by)
       VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      [title, modality, description || "", speaker || "", event_date || null, start_time || null, end_time || null,
       venue || "", Math.max(1, Number(capacity) || 100), status || "publicado", req.session.user.id]
    );
    res.status(201).json({ id: r.insertId });
  } catch (e) { console.error(e); res.status(500).json({ error: "No se pudo crear el evento." }); }
});
app.put("/api/events/:id", allow("administrador"), async (req, res) => {
  try {
    const { title, modality, description, speaker, event_date, start_time, end_time, venue, capacity, status } = req.body;
    await pool.query(
      `UPDATE events SET title=?,modality=?,description=?,speaker=?,event_date=?,start_time=?,end_time=?,venue=?,capacity=?,status=? WHERE id=?`,
      [title, modality, description || "", speaker || "", event_date || null, start_time || null, end_time || null,
       venue || "", Math.max(1, Number(capacity) || 100), status, req.params.id]
    );
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: "No se pudo actualizar." }); }
});
app.delete("/api/events/:id", allow("administrador"), async (req, res) => {
  try { await pool.query("DELETE FROM events WHERE id=?", [req.params.id]); res.json({ ok: true }); }
  catch (e) { console.error(e); res.status(500).json({ error: "No se pudo eliminar." }); }
});

app.post("/api/events/:id/register", allow("participante"), async (req, res) => {
  try {
    const [[event]] = await pool.query("SELECT * FROM events WHERE id=? AND status='publicado'", [req.params.id]);
    if (!event) return res.status(404).json({ error: "Evento no disponible." });
    const [[count]] = await pool.query("SELECT COUNT(*) AS total FROM registrations WHERE event_id=?", [req.params.id]);
    if (count.total >= event.capacity) return res.status(409).json({ error: "El evento ya alcanzó su capacidad." });
    await pool.query("INSERT INTO registrations(user_id,event_id) VALUES(?,?)", [req.session.user.id, req.params.id]);
    res.status(201).json({ ok: true });
  } catch (e) {
    if (e.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "Ya estás inscrito en este evento." });
    console.error(e); res.status(500).json({ error: "No se pudo completar la inscripción." });
  }
});
app.get("/api/my/registrations", allow("participante"), async (req, res) => {
  const [rows] = await pool.query(
    `SELECT r.id,r.attendance_confirmed,r.certificate_code,e.title,e.modality,e.event_date,e.start_time,e.venue
     FROM registrations r JOIN events e ON e.id=r.event_id WHERE r.user_id=? ORDER BY e.event_date`, [req.session.user.id]);
  res.json({ registrations: rows });
});

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase())
});
const upload = multer({
  storage, limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, [".pdf", ".doc", ".docx", ".ppt", ".pptx"].includes(ext));
  }
});
app.post("/api/events/:id/submissions", allow("participante"), upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Adjunta un archivo PDF, Word o PowerPoint de máximo 10 MB." });
    const [r] = await pool.query(
      "INSERT INTO submissions(user_id,event_id,original_name,stored_name) VALUES(?,?,?,?)",
      [req.session.user.id, req.params.id, req.file.originalname, req.file.filename]
    );
    res.status(201).json({ id: r.insertId, message: "Archivo recibido." });
  } catch (e) { console.error(e); res.status(500).json({ error: "No se pudo guardar el archivo." }); }
});

app.get("/api/coordinator/registrations", allow("administrador", "coordinador"), async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT r.id,r.attendance_confirmed,r.certificate_code,u.name,u.email,e.title,e.event_date
     FROM registrations r JOIN users u ON u.id=r.user_id JOIN events e ON e.id=r.event_id
     ORDER BY e.event_date,u.name`);
  res.json({ registrations: rows });
});
app.patch("/api/coordinator/registrations/:id/attendance", allow("administrador", "coordinador"), async (req, res) => {
  try {
    const confirmed = req.body.confirmed ? 1 : 0;
    const code = confirmed ? "ITACE-" + crypto.randomBytes(5).toString("hex").toUpperCase() : null;
    await pool.query("UPDATE registrations SET attendance_confirmed=?,certificate_code=? WHERE id=?",
      [confirmed, code, req.params.id]);
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: "No se pudo actualizar la asistencia." }); }
});
app.get("/api/admin/users", allow("administrador"), async (_req, res) => {
  const [users] = await pool.query("SELECT id,name,email,role,active,created_at FROM users ORDER BY created_at DESC");
  res.json({ users });
});
app.patch("/api/admin/users/:id", allow("administrador"), async (req, res) => {
  const { role, active } = req.body;
  if (!roles.includes(role)) return res.status(400).json({ error: "Perfil inválido." });
  if (Number(req.params.id) === req.session.user.id && (role !== "administrador" || !active))
    return res.status(400).json({ error: "No puedes quitarte tu propio acceso de administrador." });
  await pool.query("UPDATE users SET role=?,active=? WHERE id=?", [role, active ? 1 : 0, req.params.id]);
  res.json({ ok: true });
});
app.get("/api/admin/submissions", allow("administrador"), async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT s.id,s.original_name,s.stored_name,s.uploaded_at,u.name,u.email,e.title
     FROM submissions s JOIN users u ON u.id=s.user_id JOIN events e ON e.id=s.event_id ORDER BY s.uploaded_at DESC`);
  res.json({ submissions: rows });
});
app.get("/api/admin/submissions/:id/download", allow("administrador", "coordinador"), async (req, res) => {
  const [[row]] = await pool.query("SELECT original_name,stored_name FROM submissions WHERE id=?", [req.params.id]);
  if (!row) return res.status(404).json({ error: "Archivo no encontrado." });
  res.download(path.join(uploadDir, row.stored_name), row.original_name);
});

app.get("/api/my/certificates/:registrationId", allow("participante"), async (req, res) => {
  const [[r]] = await pool.query(
    `SELECT u.name,e.title,e.event_date,r.certificate_code,r.attendance_confirmed
     FROM registrations r JOIN users u ON u.id=r.user_id JOIN events e ON e.id=r.event_id
     WHERE r.id=? AND r.user_id=?`, [req.params.registrationId, req.session.user.id]);
  if (!r || !r.attendance_confirmed || !r.certificate_code)
    return res.status(403).json({ error: "La constancia estará disponible cuando coordinación confirme tu asistencia." });
  const date = r.event_date ? new Date(r.event_date).toLocaleDateString("es-MX") : "Fecha del evento";
  const html = `<!doctype html><html lang="es"><meta charset="utf-8"><title>Constancia ITACE</title>
  <style>body{font-family:Georgia,serif;background:#f4f1e9;padding:40px}.paper{max-width:900px;margin:auto;background:white;border:12px double #9c7b37;padding:70px;text-align:center;color:#172b45}.brand{font: bold 22px Arial;color:#8a1d35;letter-spacing:3px}.name{font-size:34px;color:#8a1d35;margin:30px}.line{border-top:1px solid #aaa;width:65%;margin:45px auto 10px}.code{font:13px Arial;color:#666}</style>
  <div class="paper"><div class="brand">ITACE · CONGRESO ACADÉMICO</div><h1>CONSTANCIA DE PARTICIPACIÓN</h1><p>Se otorga la presente constancia a</p><div class="name">${escapeHtml(r.name)}</div><p>Por su participación en:</p><h2>${escapeHtml(r.title)}</h2><p>${date}</p><div class="line"></div><p>Comité Organizador · Congreso Académico ITACE</p><p class="code">Folio de verificación: ${r.certificate_code}</p><button onclick="window.print()">Imprimir / Guardar PDF</button></div></html>`;
  res.type("html").send(html);
});
function escapeHtml(s) { return String(s || "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log(`Congreso ITACE disponible en http://localhost:${PORT}`));
