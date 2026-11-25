const mongoose = require("mongoose");

const adjuntoSchema = new mongoose.Schema(
  {
    nombre: { type: String, required: true },
    ruta: { type: String, required: true },
    tipo: { type: String, required: true },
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
    estado: {
      type: String,
      enum: ["Pendiente", "En revisión", "Resuelto"],
      default: "Pendiente",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Reporte", reporteSchema);
