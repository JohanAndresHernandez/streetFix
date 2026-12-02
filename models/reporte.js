const mongoose = require("mongoose");

const adjuntoSchema = new mongoose.Schema(
  {
    nombre: { type: String, required: true },
    ruta: { type: String, required: true },
    tipo: { type: String, required: true },
  },
  { _id: false }
);

const seguimientoSchema = new mongoose.Schema(
  {
    texto: { type: String, required: true, trim: true, maxlength: 1000 },
    autor: { type: String, required: true, trim: true },
    estado: { type: String, required: true },
    fecha: { type: Date, default: Date.now },
  },
  { _id: false }
);

const reporteSchema = new mongoose.Schema(
  {
    titulo: { type: String, required: true, trim: true },
    categoria: { type: String, required: true, trim: true },
    ubicacion: { type: String, required: true, trim: true },
    descripcion: { type: String, required: true, trim: true },
    adjuntos: { type: [adjuntoSchema], required: true },
    seguimientos: { type: [seguimientoSchema], default: [] },
    estado: {
      type: String,
      enum: ["Pendiente", "En revisión", "Resuelto", "Rechazado"],
      default: "Pendiente",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Reporte", reporteSchema);
