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
    const archivados = req.query.vista === "archivados";
    const estadosArchivados = ["Resuelto", "Rechazado"];
    const filtro = archivados
      ? { estado: { $in: estadosArchivados } }
      : { estado: { $nin: estadosArchivados } };
    const [reportes, cantidadActivos, cantidadArchivados] = await Promise.all([
      Reporte.find(filtro).sort({ createdAt: -1 }),
      Reporte.countDocuments({ estado: { $nin: estadosArchivados } }),
      Reporte.countDocuments({ estado: { $in: estadosArchivados } }),
    ]);

    res.render("admin-reportes", {
      administrador: req.session.administrador,
      reportes,
      archivados,
      cantidadActivos,
      cantidadArchivados,
      mensajeError: req.query.limpieza === "fallida",
      mensaje:
        req.query.exito === "1"
          ? "El reporte se actualizó correctamente."
          : req.query.nota === "1"
          ? "La nota de seguimiento fue agregada."
          : req.query.eliminado === "1"
          ? "El caso y sus fotografías se eliminaron correctamente."
          : req.query.limpieza === "fallida"
          ? "El caso se eliminó, pero algunas fotografías no se pudieron borrar. Revisa el registro del servidor."
          : null,
    });
  } catch (error) {
    console.error("Error al consultar los reportes:", error);
    res.status(500).send("No se pudieron cargar los reportes.");
  }
});

app.post("/admin/reportes/:id/estado", requiereAdministrador, async (req, res) => {
  const estadosPermitidos = ["Pendiente", "En revisión", "Resuelto", "Rechazado"];
  const estado = req.body.estado;
  const nota =
    typeof req.body.nota === "string" ? req.body.nota.trim() : "";

  if (!estadosPermitidos.includes(estado)) {
    return res.status(400).send("Estado no válido.");
  }

  if (nota.length > 1000) {
    return res.status(400).send("La nota no puede superar los 1000 caracteres.");
  }

  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).send("No se encontró el reporte.");
  }

  try {
    const reporte = await Reporte.findById(req.params.id);
    if (!reporte) {
      return res.status(404).send("No se encontró el reporte.");
    }

    const estadoAnterior = reporte.estado;
    reporte.estado = estado;
    if (nota || estadoAnterior !== estado) {
      reporte.seguimientos.push({
        texto: nota || `Estado actualizado a: ${estado}.`,
        autor: req.session.administrador.nombre,
        estado,
      });
    }

    await reporte.save();
    const vista = ["Resuelto", "Rechazado"].includes(estado)
      ? "archivados"
      : "activos";
    res.redirect(303, `/admin/reportes?vista=${vista}&exito=1`);
  } catch (error) {
    console.error("Error al actualizar el reporte:", error);
    res.status(500).send("No se pudo actualizar el reporte.");
  }
});

app.post(
  "/admin/reportes/:id/seguimiento",
  requiereAdministrador,
  async (req, res) => {
    const nota =
      typeof req.body.nota === "string" ? req.body.nota.trim() : "";

    if (!nota || nota.length > 1000) {
      return res
        .status(400)
        .send("La nota debe tener entre 1 y 1000 caracteres.");
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).send("No se encontró el reporte.");
    }

    try {
      const reporte = await Reporte.findById(req.params.id);
      if (!reporte) {
        return res.status(404).send("No se encontró el reporte.");
      }

      reporte.seguimientos.push({
        texto: nota,
        autor: req.session.administrador.nombre,
        estado: reporte.estado,
      });
      await reporte.save();

      const vista = ["Resuelto", "Rechazado"].includes(reporte.estado)
        ? "archivados"
        : "activos";
      res.redirect(303, `/admin/reportes?vista=${vista}&nota=1`);
    } catch (error) {
      console.error("Error al agregar seguimiento al reporte:", error);
      res.status(500).send("No se pudo agregar la nota de seguimiento.");
    }
  }
);

app.post(
  "/admin/reportes/:id/eliminar",
  requiereAdministrador,
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).send("No se encontró el reporte.");
    }

    try {
      const reporte = await Reporte.findById(req.params.id);
      if (!reporte) {
        return res.status(404).send("No se encontró el reporte.");
      }

      await reporte.deleteOne();

      let falloLimpieza = false;
      for (const adjunto of reporte.adjuntos) {
        const rutaArchivo = obtenerRutaAdjuntoLocal(adjunto.ruta);
        if (!rutaArchivo) {
          console.error("No se eliminó un adjunto con una ruta no permitida.");
          falloLimpieza = true;
          continue;
        }

        try {
          await fs.promises.unlink(rutaArchivo);
        } catch (error) {
          if (error.code !== "ENOENT") {
            console.error("No se pudo eliminar una fotografía del reporte:", error);
            falloLimpieza = true;
          }
        }
      }

      const vista = req.body.vista === "archivados" ? "archivados" : "activos";
      const resultado = falloLimpieza ? "limpieza=fallida" : "eliminado=1";
      res.redirect(303, `/admin/reportes?vista=${vista}&${resultado}`);
    } catch (error) {
      console.error("Error al eliminar el reporte:", error);
      res.status(500).send("No se pudo eliminar el reporte.");
    }
  }
);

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

function obtenerRutaAdjuntoLocal(ruta) {
  const prefijoUploads = "/assets/uploads/";
  if (typeof ruta !== "string" || !ruta.startsWith(prefijoUploads)) {
    return null;
  }

  const nombreArchivo = ruta.slice(prefijoUploads.length);
  if (!nombreArchivo || path.basename(nombreArchivo) !== nombreArchivo) {
    return null;
  }

  const directorioUploads = path.resolve(carpetaUploads);
  const rutaArchivo = path.resolve(directorioUploads, nombreArchivo);
  return path.dirname(rutaArchivo) === directorioUploads ? rutaArchivo : null;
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
