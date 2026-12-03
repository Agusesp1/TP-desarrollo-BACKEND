jest.mock('../../src/models/user.model', () => ({
  findOne: jest.fn()
}));

const User = require('../../src/models/user.model');
const {
  validateRegistro,
  validateLogin
} = require('../../src/middlewares/auth.middleware');

const crearResMock = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('auth.middleware - Validaciones de registro y login', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('validateRegistro', () => {
    const bodyValido = {
      name: 'Juan',
      lastname: 'Pérez',
      dni: '40123456',
      dateNac: '15/05/1998',
      email: 'juan.perez@example.com',
      password: 'Password123'
    };

    test('debe devolver 400 si falta algún campo obligatorio', async () => {
      const req = { body: { name: 'Juan', email: 'juan@example.com' } };
      const res = crearResMock();
      const next = jest.fn();

      await validateRegistro(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: 'Todos los campos son obligatorios'
        })
      );
      expect(next).not.toHaveBeenCalled();
    });

    test('debe devolver 400 si la contraseña tiene menos de 6 caracteres', async () => {
      const req = { body: { ...bodyValido, password: '123' } };
      const res = crearResMock();
      const next = jest.fn();

      await validateRegistro(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: 'La contraseña debe tener al menos 6 caracteres'
        })
      );
      expect(next).not.toHaveBeenCalled();
    });

    test('debe devolver 400 si el formato del correo electrónico no es válido', async () => {
      const req = { body: { ...bodyValido, email: 'correo-invalido' } };
      const res = crearResMock();
      const next = jest.fn();

      await validateRegistro(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: 'El formato del correo electrónico no es válido'
        })
      );
      expect(next).not.toHaveBeenCalled();
    });

    test('debe devolver 400 si el DNI contiene caracteres no numéricos', async () => {
      const req = { body: { ...bodyValido, dni: '40ABC123' } };
      const res = crearResMock();
      const next = jest.fn();

      await validateRegistro(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: 'El DNI debe contener solo dígitos numéricos'
        })
      );
      expect(next).not.toHaveBeenCalled();
    });

    test('debe devolver 409 si el correo electrónico ya está registrado', async () => {
      const req = { body: bodyValido };
      const res = crearResMock();
      const next = jest.fn();

      User.findOne.mockResolvedValueOnce({ id: 1, email: bodyValido.email });

      await validateRegistro(req, res, next);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: 'El correo electrónico ya se encuentra registrado'
        })
      );
      expect(next).not.toHaveBeenCalled();
    });

    test('debe devolver 409 si el DNI ya está registrado', async () => {
      const req = { body: bodyValido };
      const res = crearResMock();
      const next = jest.fn();

      User.findOne
        .mockResolvedValueOnce(null) // email no existe
        .mockResolvedValueOnce({ id: 2, dni: bodyValido.dni }); // dni sí existe

      await validateRegistro(req, res, next);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: 'El DNI ya se encuentra registrado'
        })
      );
      expect(next).not.toHaveBeenCalled();
    });

    test('debe llamar a next() cuando todos los datos son válidos y únicos', async () => {
      const req = { body: bodyValido };
      const res = crearResMock();
      const next = jest.fn();

      User.findOne.mockResolvedValue(null);

      await validateRegistro(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe('validateLogin', () => {
    test('debe devolver 400 si falta el correo o la contraseña', async () => {
      const req = { body: { email: 'socio@example.com' } };
      const res = crearResMock();
      const next = jest.fn();

      await validateLogin(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(next).not.toHaveBeenCalled();
    });

    test('debe devolver 401 si el usuario no existe', async () => {
      const req = { body: { email: 'noexiste@example.com', password: 'Password123' } };
      const res = crearResMock();
      const next = jest.fn();

      User.findOne.mockResolvedValue(null);

      await validateLogin(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    test('debe devolver 403 si la cuenta está desactivada', async () => {
      const req = { body: { email: 'baja@example.com', password: 'Password123' } };
      const res = crearResMock();
      const next = jest.fn();

      User.findOne.mockResolvedValue({
        id: 1,
        status: false,
        validatePassword: jest.fn()
      });

      await validateLogin(req, res, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    test('debe devolver 403 si el usuario aún no verificó su correo', async () => {
      const req = { body: { email: 'sinverificar@example.com', password: 'Password123' } };
      const res = crearResMock();
      const next = jest.fn();

      User.findOne.mockResolvedValue({
        id: 1,
        status: true,
        isEmailVerified: false,
        validatePassword: jest.fn().mockResolvedValue(true)
      });

      await validateLogin(req, res, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: 'Debes verificar tu correo electrónico antes de iniciar sesión.'
        })
      );
      expect(next).not.toHaveBeenCalled();
    });

    test('debe llamar a next() y asignar req.userFound cuando las credenciales son válidas', async () => {
      const req = { body: { email: 'valido@example.com', password: 'Password123' } };
      const res = crearResMock();
      const next = jest.fn();

      const mockUser = {
        id: 1,
        status: true,
        isEmailVerified: true,
        validatePassword: jest.fn().mockResolvedValue(true)
      };
      User.findOne.mockResolvedValue(mockUser);

      await validateLogin(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(req.userFound).toBe(mockUser);
    });
  });
});
