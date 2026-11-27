# Congreso Académico ITACE

Aplicación web con inicio de sesión, perfiles con permisos, eventos, inscripciones, confirmación de asistencia, carga de archivos y constancias imprimibles.

## Tecnología
- Node.js + Express
- MySQL
- Sesiones guardadas en MySQL
- HTML, CSS y JavaScript sin framework

## Requisitos
- Node.js 20 o superior
- MySQL 8 o compatible
- Visual Studio Code (opcional)

## Instalación local en Windows

1. Instala Node.js LTS y MySQL Server.
2. Descomprime el ZIP y abre en Visual Studio Code la carpeta `congreso_academico_itace` (la que contiene `package.json`).
3. En MySQL Workbench abre `schema.sql` y ejecútalo completo. Esto crea la base `congreso_itace` y sus tablas.
4. Copia `.env.example`, pégalo en la misma carpeta y cambia el nombre de la copia a `.env`.
5. Abre `.env` y escribe los datos de tu MySQL: `DB_USER`, `DB_PASSWORD`, `DB_NAME`. Cambia también `SESSION_SECRET` por una clave larga y privada.
6. En la terminal de VS Code ejecuta:

   ```bash
   npm install
   npm run admin -- "Administrador ITACE" admin@itace.edu.mx "CambiaEstaClave2026!"
   npm start
   ```

7. Abre `http://localhost:3000` en el navegador e inicia sesión con el correo y contraseña del administrador que acabas de crear.

## Crear perfiles y usuarios
- En el inicio de sesión se elige el perfil de acceso y el servidor verifica que coincida con el perfil real de la cuenta; elegir otro perfil no concede permisos.
- Las personas pueden crear su cuenta desde **Crear cuenta**. Por seguridad, quedan como `participante`.
- El administrador entra a **Usuarios y perfiles** y asigna el perfil adecuado: administrador, coordinador, participante o visitante.
- No compartas la cuenta administradora. Crea cuentas individuales para coordinadores.

## Permisos incluidos
- **Administrador:** control de plataforma, eventos, perfiles, asistencias y archivos recibidos.
- **Coordinador:** consulta eventos, consulta registros y confirma/revierte asistencias; puede consultar el programa y descargar archivos que tenga habilitados el servidor.
- **Participante:** consulta eventos, se inscribe, envía archivos PDF/Word/PowerPoint y descarga su constancia cuando coordinación confirme asistencia.
- **Visitante:** consulta eventos publicados, programa e información institucional.

## Modalidades incluidas
CONFERENCIA MAGISTRAL, PONENCIA, TALLER, PANEL DE EXPERTOS, MESA DE DIALOGO, SIMPOSIO, CONVERSATORIO, PRESENTACION DE PROYECTOS, FOTO ACADEMICO, CONFERENCIA DE CLAUSURA y CONFERENCIA DE INAUGURACION.

## Publicación en Internet
Para uso real por docentes desde distintos lugares necesitas:
1. Un servicio de alojamiento que ejecute Node.js.
2. Una base MySQL accesible desde ese servidor.
3. Variables de entorno configuradas en el proveedor (no subas `.env` al repositorio).
4. HTTPS activo y `NODE_ENV=production`.
5. Un almacenamiento persistente y privado para `uploads/`. Si tu hosting usa disco temporal, configura almacenamiento de objetos privado antes de recibir documentos reales.
6. Un dominio institucional o subdominio autorizado y revisión de aviso de privacidad, seguridad y operación por el área responsable de ITACE.

El proyecto está preparado para ejecución local. Antes de abrirlo a usuarios reales, el área técnica debe revisar políticas de privacidad, respaldos, límites de carga, recuperación de contraseña, correo de verificación, monitoreo y almacenamiento de archivos. No uses datos personales reales en una demostración pública.

## Solución de problemas
- `ECONNREFUSED`: MySQL no está iniciado o el host/puerto son incorrectos.
- `Access denied`: revisa usuario y contraseña de MySQL en `.env`.
- `Unknown database`: ejecuta `schema.sql`.
- `npm` no se reconoce: instala Node.js y reinicia VS Code.
- Puerto ocupado: cambia `PORT` en `.env`.

## Sitio institucional
https://itace.edu.mx/
