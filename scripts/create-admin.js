require("dotenv").config();
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");
(async () => {
  const name = process.argv[2], email = process.argv[3], password = process.argv[4];
  if (!name || !email || !password || password.length < 10) {
    console.log('Uso: npm run admin -- "Nombre" correo@itace.edu.mx "ContraseñaDe10+"');
    process.exit(1);
  }
  const db = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1", port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root", password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "congreso_itace"
  });
  try {
    const hash = await bcrypt.hash(password, 12);
    await db.execute(
      `INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'administrador')
       ON DUPLICATE KEY UPDATE name=VALUES(name),password_hash=VALUES(password_hash),role='administrador',active=1`,
      [name, email.toLowerCase(), hash]
    );
    console.log("Administrador creado/actualizado correctamente:", email);
  } finally { await db.end(); }
})().catch(e => { console.error(e); process.exit(1); });
