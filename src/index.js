require('dotenv').config();
const app = require('./app');
const sequelize = require('./config/db');
const initializeData = require('./config/seed');

const PORT = process.env.PORT || 3000;

// Probar conexión a la base de datos con Sequelize e inicializar datos al iniciar el servidor
sequelize.authenticate()
  .then(async () => {
    console.log('✅ Conexión exitosa a la base de datos MySQL mediante Sequelize');
    await initializeData();
  })
  .catch((error) => {
    console.warn('⚠️ No se pudo conectar a MySQL mediante Sequelize al iniciar:', error.message);
  });

// Iniciar servidor
const HOST = '0.0.0.0';
app.listen(PORT, HOST, () => {
  console.log(`🚀 Servidor escuchando en http://${HOST}:${PORT}`);
});
