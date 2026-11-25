const mongoose = require("mongoose");

const usuarioSchema = new mongoose.Schema({
  nombre: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  contrasenaHash: { type: String, required: true },
  rol: {
    type: String,
    enum: ["administrador"],
    default: "administrador",
  },
});

module.exports = mongoose.model("Usuario", usuarioSchema);
