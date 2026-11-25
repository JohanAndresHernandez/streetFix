require("dotenv").config();

const express = require("express");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const path = require("node:path");
const fs = require("node:fs");
const multer = require("multer");
const session = require("express-session");
const Usuario = require("./models/usuario");
const Reporte = require("./models/reporte");

const app = express();
const port = process.env.PORT || 3000;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use("/assets", express.static(path.join(__dirname, "assets")));
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    name: "streetfix.sid",
    secret: process.env.SESSION_SECRET || "streetfix-desarrollo-cambiar",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
    },
  })
);

const carpetaUploads = path.join(__dirname, "assets", "uploads");
fs.mkdirSync(carpetaUploads, { recursive: true });

const almacenamientoFotos = multer.diskStorage({
  destination: (req, file, callback) => callback(null, carpetaUploads),
  filename: (req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const nombreSeguro = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${extension}`;
    callback(null, nombreSeguro);
  },
});

const subirFotos = multer({
  storage: almacenamientoFotos,
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (req, file, callback) => {
    if (file.mimetype.startsWith("image/")) {
      callback(null, true);
    } else {
      callback(new multer.MulterError("LIMIT_UNEXPECTED_FILE", file.fieldname));
    }
  },
});

// Mostrar la página principal.
app.get("/", (req, res) => {
  res.render("principal");
});

app.get("/principal", (req, res) => {
  res.render("principal");
});

app.get("/inicio", (req, res) => {
  res.render("inicio");
});

// Mostrar el formulario de inicio de sesión.
app.get("/login", (req, res) => {
  if (req.session.administrador) {
    return res.redirect(303, "/admin/reportes");
  }

  res.render("login");
});

// Buscar la cuenta en MongoDB y comprobar su contraseña.
app.post("/login", async (req, res) => {
  const email =
    typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const contrasena =
    typeof req.body.contrasena === "string" ? req.body.contrasena : "";

  try {
    const usuario = await Usuario.findOne({ email });

    if (!usuario || !validarContrasena(contrasena, usuario.contrasenaHash)) {
      return res.status(401).render("login", {
        errorLogin: "Correo o contraseña incorrectos.",
        email,
      });
    }

    if (usuario.rol !== "administrador") {
      return res.status(403).render("login", {
        errorLogin: "Este acceso es exclusivo para administradores.",
        email,
      });
    }

    req.session.administrador = {
      id: usuario.id,
      nombre: usuario.nombre,
      email: usuario.email,
    };

    res.redirect(303, "/admin/reportes");
  } catch (error) {
    console.error("Error al buscar la cuenta en MongoDB:", error);
    res.status(500).render("login", {
      errorLogin: "No se pudo iniciar sesión. Intenta de nuevo.",
      email,
    });
  }
});

app.get("/register", (req, res) => {
  res.redirect(302, "/login");
});

app.get("/reportes", (req, res) => {
  res.render("reportes", {
    mensaje: req.query.exito === "1" ? "Reporte enviado correctamente." : null,
  });
});

app.post("/reportes", subirFotos.array("fotos", 5), async (req, res) => {
  const titulo =
    typeof req.body.titulo === "string" ? req.body.titulo.trim() : "";
  const categoria =
    typeof req.body.categoria === "string" ? req.body.categoria.trim() : "";
  const ubicacion =
    typeof req.body.ubicacion === "string" ? req.body.ubicacion.trim() : "";
  const descripcion =
    typeof req.body.descripcion === "string" ? req.body.descripcion.trim() : "";
  const fotos = Array.isArray(req.files) ? req.files : [];

  if (!titulo || !categoria || !ubicacion || !descripcion || fotos.length === 0) {
    eliminarFotos(fotos);
    return res.status(400).render("reportes", {
      errorReporte:
        "Completa todos los campos y agrega al menos una fotografía.",
      titulo,
      categoria,
      ubicacion,
      descripcion,
    });
  }

  try {
    await Reporte.create({
      titulo,
      categoria,
      ubicacion,
      descripcion,
      adjuntos: fotos.map((foto) => ({
        nombre: foto.originalname,
        ruta: `/assets/uploads/${foto.filename}`,
        tipo: foto.mimetype,
      })),
    });

    res.redirect(303, "/reportes?exito=1");
  } catch (error) {
    eliminarFotos(fotos);
    console.error("Error al guardar el reporte:", error);
    res.status(500).render("reportes", {
      errorReporte: "No se pudo enviar el reporte. Intenta de nuevo.",
      titulo,
      categoria,
      ubicacion,
      descripcion,
    });
  }
});

function requiereAdministrador(req, res, next) {
  if (!req.session.administrador) {
    return res.redirect(303, "/login");
  }

  next();
}

app.get("/admin/reportes", requiereAdministrador, async (req, res) => {
  try {
    const reportes = await Reporte.find().sort({ createdAt: -1 });
    res.render("admin-reportes", {
      administrador: req.session.administrador,
      reportes,
      mensaje:
        req.query.exito === "1"
          ? "El estado del reporte fue actualizado."
          : null,
    });
  } catch (error) {
    console.error("Error al consultar los reportes:", error);
    res.status(500).send("No se pudieron cargar los reportes.");
  }
});

app.post("/admin/reportes/:id/estado", requiereAdministrador, async (req, res) => {
  const estadosPermitidos = ["Pendiente", "En revisión", "Resuelto"];
  const estado = req.body.estado;

  if (!estadosPermitidos.includes(estado)) {
    return res.status(400).send("Estado no válido.");
  }

  try {
    await Reporte.findByIdAndUpdate(req.params.id, { estado });
    res.redirect(303, "/admin/reportes?exito=1");
  } catch (error) {
    console.error("Error al actualizar el reporte:", error);
    res.status(500).send("No se pudo actualizar el reporte.");
  }
});

app.post("/logout", requiereAdministrador, (req, res) => {
  req.session.destroy(() => {
    res.redirect(303, "/");
  });
});

app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(400).render("reportes", {
        errorReporte: "Una fotografía supera el límite de 5 MB.",
      });
    }

    if (error.code === "LIMIT_FILE_COUNT") {
      return res.status(400).render("reportes", {
        errorReporte: "Puedes agregar hasta 5 fotografías.",
      });
    }

    return res.status(400).render("reportes", {
      errorReporte: "Solo puedes adjuntar archivos de imagen.",
    });
  }

  next(error);
});

async function iniciarServidor() {
  try {
    const uri =
      process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/streetfix";
    await mongoose.connect(uri);
    await crearAdministradorInicial();
    console.log("Conectado a MongoDB.");
    app.listen(port, "0.0.0.0", () => {
      console.log(`Servidor público en http://localhost:${port}`);
      console.log(`Desde otros equipos usa http://<tu-ip>:${port}`);
    });
  } catch (error) {
    console.error("No se pudo conectar a MongoDB:", error);
    process.exit(1);
  }
}

function validarContrasena(contrasena, contrasenaGuardada) {
  if (typeof contrasenaGuardada !== "string") return false;

  const [sal, hashGuardado] = contrasenaGuardada.split(":");
  if (!sal || !hashGuardado) return false;

  const hashIngresado = crypto.scryptSync(contrasena, sal, 64);
  const hashGuardadoBuffer = Buffer.from(hashGuardado, "hex");

  return (
    hashGuardadoBuffer.length === hashIngresado.length &&
    crypto.timingSafeEqual(hashGuardadoBuffer, hashIngresado)
  );
}

function crearContrasena(contrasena) {
  const sal = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(contrasena, sal, 64).toString("hex");
  return `${sal}:${hash}`;
}

function eliminarFotos(fotos) {
  for (const foto of fotos) {
    fs.unlink(foto.path, () => {});
  }
}

async function crearAdministradorInicial() {
  const email = process.env.STREETFIX_ADMIN_EMAIL;
  const contrasena = process.env.STREETFIX_ADMIN_PASSWORD;

  if (!email || !contrasena) return;

  const emailNormalizado = email.trim().toLowerCase();
  const administrador = await Usuario.findOne({ email: emailNormalizado });

  if (administrador) {
    let debeGuardar = false;

    if (administrador.rol !== "administrador") {
      administrador.rol = "administrador";
      debeGuardar = true;
    }

    if (!validarContrasena(contrasena, administrador.contrasenaHash)) {
      administrador.contrasenaHash = crearContrasena(contrasena);
      debeGuardar = true;
    }

    if (debeGuardar) {
      await administrador.save();
    }
    return;
  }

  await Usuario.create({
    nombre: "Administrador",
    email: emailNormalizado,
    contrasenaHash: crearContrasena(contrasena),
    rol: "administrador",
  });
}

iniciarServidor();
