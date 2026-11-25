const mongoose = require('mongoose'); 
 
const mensajeSchema = new mongoose.Schema({ 
    nombre: { type: String, required: true }, 
    correo: { type: String, required: true }, 
    fecha: { type: Date, default: Date.now } 
}); 

module.exports = mongoose.model('Mensaje', mensajeSchema);