const request = require('supertest');
const app = require('../../src/app');
const User = require('../../src/models/user.model');
const Quota = require('../../src/models/quota.model');
const PriceCuota = require('../../src/models/priceCuota.model');
const emailService = require('../../src/services/email.service');
const { hashPassword, comparePassword, isBcryptHash } = require('../../src/utils/hash.util');

describe('Integración API - Flujo completo de Autenticación y Generación de Cuotas (/api/auth)', () => {
  let usersDB;
  let quotasDB;
  let nextUserId;
  let nextQuotaId;

  // Helper para crear instancias compatibles con Sequelize usando encriptación real (bcrypt)
  const crearInstanciaUsuario = async (data) => {
    const hashedPassword = await hashPassword(data.password);
    const registro = {
      id: nextUserId++,
      role: 'user',
      category: 'Inicial',
      status: true,
      enrollment_date: new Date(),
      isEmailVerified: false,
      emailVerificationToken: null,
      twoFactorCode: null,
      twoFactorCodeExpires: null,
      resetPasswordToken: null,
      resetPasswordExpires: null,
      trustedDevices: [],
      ...data,
      password: hashedPassword,
      changed: jest.fn(),
      save: jest.fn(async function save() {
        return this;
      }),
      validatePassword: async function validatePassword(plainPassword) {
        return await comparePassword(plainPassword, this.password);
      },
      toJSON: function toJSON() {
        const {
          changed,
          save,
          validatePassword,
          toJSON: _toJSON,
          ...plainFields
        } = this;
        return { ...plainFields };
      }
    };
    return registro;
  };

  beforeAll(() => {
    usersDB = [];
    quotasDB = [];
    nextUserId = 1;
    nextQuotaId = 1;

    jest.spyOn(User, 'create').mockImplementation(async (data) => {
      const nuevoUsuario = await crearInstanciaUsuario(data);
      usersDB.push(nuevoUsuario);
      return nuevoUsuario;
    });

    jest.spyOn(User, 'findOne').mockImplementation(async ({ where }) => {
      return (
        usersDB.find((u) =>
          Object.entries(where).every(([key, value]) => u[key] === value)
        ) || null
      );
    });

    jest.spyOn(User, 'findByPk').mockImplementation(async (id) => {
      return usersDB.find((u) => u.id === Number(id)) || null;
    });

    jest.spyOn(Quota, 'findAll').mockImplementation(async ({ where } = {}) => {
      if (!where) return [...quotasDB];
      return quotasDB.filter((q) =>
        Object.entries(where).every(([key, value]) => q[key] === value)
      );
    });

    jest.spyOn(Quota, 'bulkCreate').mockImplementation(async (items) => {
      const creadas = items.map((item) => ({
        id: nextQuotaId++,
        ...item
      }));
      quotasDB.push(...creadas);
      return creadas;
    });

    jest.spyOn(PriceCuota, 'findOne').mockResolvedValue({ amount: 20000 });

    jest.spyOn(emailService, 'enviarMailVerificacion').mockResolvedValue({ success: true });
    jest.spyOn(emailService, 'enviarMail2FA').mockResolvedValue({ success: true });
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  test('GET / debe responder que el servidor backend funciona correctamente', async () => {
    const res = await request(app).get('/');

    expect(res.status).toBe(200);
    expect(res.body.message).toContain('Backend');
  });

  test('Flujo integral: registro -> cuotas iniciales -> bloqueo sin verificar -> verificación -> login 2FA -> dispositivo de confianza', async () => {
    const payloadRegistro = {
      name: 'Sofía',
      lastname: 'Martínez',
      dni: '41987654',
      dateNac: '20/08/1999',
      email: 'sofia.martinez@fitapp.com',
      password: 'PasswordSegura123'
    };

    // 1. Registro vía HTTP (Express -> validateRegistro -> authController.registro -> hashPassword -> quotaService)
    const resRegistro = await request(app)
      .post('/api/auth/registro')
      .send(payloadRegistro);

    expect(resRegistro.status).toBe(201);
    expect(resRegistro.body.success).toBe(true);
    expect(resRegistro.body.user.email).toBe('sofia.martinez@fitapp.com');
    expect(resRegistro.body.user.password).toBeUndefined(); // nunca debe exponer la contraseña

    // Verificar efectos integrados: usuario persistido con hash bcrypt + 5 cuotas iniciales generadas
    expect(usersDB).toHaveLength(1);
    expect(isBcryptHash(usersDB[0].password)).toBe(true);
    expect(quotasDB).toHaveLength(5);
    expect(quotasDB[0].amount).toBe(20000);
    expect(emailService.enviarMailVerificacion).toHaveBeenCalledTimes(1);

    // 2. Intentar registrar nuevamente el mismo correo -> middleware debe rechazar con 409
    const resDuplicado = await request(app)
      .post('/api/auth/registro')
      .send(payloadRegistro);

    expect(resDuplicado.status).toBe(409);
    expect(resDuplicado.body.success).toBe(false);

    // 3. Intentar iniciar sesión sin verificar el correo -> debe responder 403
    const resLoginSinVerificar = await request(app)
      .post('/api/auth/login')
      .send({
        email: payloadRegistro.email,
        password: payloadRegistro.password
      });

    expect(resLoginSinVerificar.status).toBe(403);
    expect(resLoginSinVerificar.body.message).toContain('verificar tu correo');

    // 4. Verificar correo con el token real generado en el registro
    const tokenVerificacion = usersDB[0].emailVerificationToken;
    expect(tokenVerificacion).toBeTruthy();

    const resVerifyEmail = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: tokenVerificacion });

    expect(resVerifyEmail.status).toBe(200);
    expect(resVerifyEmail.body.success).toBe(true);
    expect(resVerifyEmail.body.user.isEmailVerified).toBe(true);

    // 5. Login desde dispositivo nuevo -> debe requerir código 2FA de 6 dígitos
    const resLogin2FA = await request(app)
      .post('/api/auth/login')
      .send({
        email: payloadRegistro.email,
        password: payloadRegistro.password,
        deviceId: 'device-test-01'
      });

    expect(resLogin2FA.status).toBe(200);
    expect(resLogin2FA.body.success).toBe(true);
    expect(resLogin2FA.body.requiresTwoFactor).toBe(true);
    expect(emailService.enviarMail2FA).toHaveBeenCalledTimes(1);

    const codigo2FA = usersDB[0].twoFactorCode;
    expect(codigo2FA).toMatch(/^\d{6}$/);

    // 6. Verificar código 2FA registrando el dispositivo como de confianza
    const resVerify2FA = await request(app)
      .post('/api/auth/verify-2fa')
      .send({
        email: payloadRegistro.email,
        code: codigo2FA,
        deviceId: 'device-test-01'
      });

    expect(resVerify2FA.status).toBe(200);
    expect(resVerify2FA.body.success).toBe(true);
    expect(resVerify2FA.body.message).toBe('Inicio de sesión exitoso');
    expect(usersDB[0].trustedDevices).toContain('device-test-01');

    // 7. Nuevo login desde el dispositivo de confianza -> ingresa directo sin 2FA
    const resLoginConfiable = await request(app)
      .post('/api/auth/login')
      .send({
        email: payloadRegistro.email,
        password: payloadRegistro.password,
        deviceId: 'device-test-01'
      });

    expect(resLoginConfiable.status).toBe(200);
    expect(resLoginConfiable.body.success).toBe(true);
    expect(resLoginConfiable.body.requiresTwoFactor).toBeUndefined();
    expect(resLoginConfiable.body.user.email).toBe('sofia.martinez@fitapp.com');
  });
});
