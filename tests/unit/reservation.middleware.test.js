jest.mock('../../src/models/reservation.model', () => ({
  findOne: jest.fn(),
  count: jest.fn(),
  findByPk: jest.fn()
}));
jest.mock('../../src/models/shift.model', () => ({
  findByPk: jest.fn()
}));
jest.mock('../../src/models/activity.model', () => ({}));
jest.mock('../../src/models/teacher.model', () => ({}));
jest.mock('../../src/models/branch.model', () => ({}));
jest.mock('../../src/models/user.model', () => ({
  findByPk: jest.fn()
}));

const Reservation = require('../../src/models/reservation.model');
const Shift = require('../../src/models/shift.model');
const User = require('../../src/models/user.model');
const {
  shiftAplicaEnDia,
  getFechaHoyLocal,
  validateCrearReserva
} = require('../../src/middlewares/reservation.middleware');

const crearResMock = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('reservation.middleware - Reglas de turnos y validación de reservas', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('shiftAplicaEnDia', () => {
    // Referencia de calendario: 2026-12-02 = Miércoles, 2026-12-03 = Jueves,
    // 2026-12-05 = Sábado, 2026-12-06 = Domingo, 2026-12-07 = Lunes
    test('debe retornar true para "Todos los días" o cuando no se especifica día', () => {
      expect(shiftAplicaEnDia('Todos los días', '2026-12-06')).toBe(true);
      expect(shiftAplicaEnDia('', '2026-12-06')).toBe(true);
      expect(shiftAplicaEnDia(null, '2026-12-06')).toBe(true);
    });

    test('debe validar correctamente el rango "Lunes a Viernes"', () => {
      expect(shiftAplicaEnDia('Lunes a Viernes', '2026-12-07')).toBe(true); // Lunes
      expect(shiftAplicaEnDia('Lunes a Viernes', '2026-12-05')).toBe(false); // Sábado
      expect(shiftAplicaEnDia('Lunes a Viernes', '2026-12-06')).toBe(false); // Domingo
    });

    test('debe validar correctamente "Lunes a Sábado"', () => {
      expect(shiftAplicaEnDia('Lunes a Sábado', '2026-12-05')).toBe(true); // Sábado
      expect(shiftAplicaEnDia('Lunes a Sábado', '2026-12-06')).toBe(false); // Domingo
    });

    test('debe validar correctamente "Lunes, Miércoles y Viernes" y "Martes y Jueves"', () => {
      expect(shiftAplicaEnDia('Lunes, Miércoles y Viernes', '2026-12-02')).toBe(true); // Miércoles
      expect(shiftAplicaEnDia('Lunes, Miércoles y Viernes', '2026-12-03')).toBe(false); // Jueves
      expect(shiftAplicaEnDia('Martes y Jueves', '2026-12-03')).toBe(true); // Jueves
      expect(shiftAplicaEnDia('Martes y Jueves', '2026-12-02')).toBe(false); // Miércoles
    });

    test('debe reconocer días individuales incluso con tildes', () => {
      expect(shiftAplicaEnDia('Miércoles', '2026-12-02')).toBe(true);
      expect(shiftAplicaEnDia('Sábado', '2026-12-05')).toBe(true);
      expect(shiftAplicaEnDia('Domingo', '2026-12-07')).toBe(false);
    });
  });

  describe('validateCrearReserva', () => {
    test('debe devolver 400 si faltan campos obligatorios', async () => {
      const req = { body: { user_id: 1 } };
      const res = crearResMock();
      const next = jest.fn();

      await validateCrearReserva(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: 'El socio, el turno y la fecha son obligatorios'
        })
      );
      expect(next).not.toHaveBeenCalled();
    });

    test('debe devolver 400 si la fecha de reserva no es el día de hoy', async () => {
      const req = { body: { user_id: 1, shift_id: 2, date: '2099-01-01' } };
      const res = crearResMock();
      const next = jest.fn();

      await validateCrearReserva(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: 'Solo se permite reservar turnos para el día de hoy.'
        })
      );
      expect(next).not.toHaveBeenCalled();
    });

    test('debe devolver 404 si el usuario no existe o está inactivo', async () => {
      const hoy = getFechaHoyLocal();
      const req = { body: { user_id: 99, shift_id: 2, date: hoy } };
      const res = crearResMock();
      const next = jest.fn();

      User.findByPk.mockResolvedValue(null);

      await validateCrearReserva(req, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: 'Usuario no encontrado o inactivo.'
        })
      );
      expect(next).not.toHaveBeenCalled();
    });

    test('debe devolver 400 si el turno no tiene cupos disponibles', async () => {
      const hoy = getFechaHoyLocal();
      const req = { body: { user_id: 1, shift_id: 5, date: hoy } };
      const res = crearResMock();
      const next = jest.fn();

      User.findByPk.mockResolvedValue({ id: 1, status: true });
      Shift.findByPk.mockResolvedValue({
        id: 5,
        status: true,
        dayOfWeek: 'Todos los días',
        activity: { name: 'Spinning', capacity: 10 }
      });
      Reservation.findOne.mockResolvedValue(null);
      Reservation.count.mockResolvedValue(10);

      await validateCrearReserva(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: expect.stringContaining('No hay cupos disponibles')
        })
      );
      expect(next).not.toHaveBeenCalled();
    });

    test('debe llamar a next() y calcular cuposRestantes cuando todas las validaciones pasan', async () => {
      const hoy = getFechaHoyLocal();
      const req = { body: { user_id: 1, shift_id: 5, date: hoy } };
      const res = crearResMock();
      const next = jest.fn();

      const mockUser = { id: 1, status: true };
      const mockShift = {
        id: 5,
        status: true,
        dayOfWeek: 'Todos los días',
        activity: { name: 'Funcional', capacity: 15 }
      };

      User.findByPk.mockResolvedValue(mockUser);
      Shift.findByPk.mockResolvedValue(mockShift);
      Reservation.findOne.mockResolvedValue(null);
      Reservation.count.mockResolvedValue(4);

      await validateCrearReserva(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(req.targetUser).toBe(mockUser);
      expect(req.shift).toBe(mockShift);
      expect(req.cuposRestantes).toBe(10);
    });
  });
});
