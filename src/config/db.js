require('dotenv').config();
const { Sequelize } = require('sequelize');

const commonOptions = {
  dialect: 'mysql',
  logging: false, // Puedes cambiar a console.log para debug
  pool: {
    max: 10,
    min: 0,
    acquire: 30000,
    idle: 10000
  },
  define: {
    timestamps: false // No crear createdAt / updatedAt automáticamente
  },
  ...(process.env.DB_SSL === 'true'
    ? {
        dialectOptions: {
          ssl: {
            require: true,
            rejectUnauthorized: false
          }
        }
      }
    : {})
};

const dbUrl = process.env.MYSQL_URL || process.env.DATABASE_URL;

const sequelize = dbUrl
  ? new Sequelize(dbUrl, commonOptions)
  : new Sequelize(
      process.env.DB_NAME || process.env.MYSQLDATABASE || 'tp_desarrollo_backend',
      process.env.DB_USER || process.env.MYSQLUSER || 'root',
      process.env.DB_PASSWORD || process.env.MYSQLPASSWORD || '4644',
      {
        ...commonOptions,
        host: process.env.DB_HOST || process.env.MYSQLHOST || 'localhost',
        port: Number(process.env.DB_PORT || process.env.MYSQLPORT || 3306)
      }
    );

module.exports = sequelize;
